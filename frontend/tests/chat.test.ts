import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readEvents, sessionTurns, Turn, type ChatEvent } from '../src/chat.ts';

test('restores a session as completed turns in message order', () => {
  const turns = sessionTurns({
    id: 'test',
    createdAt: 0,
    messages: [
      { role: 'user', text: 'First question' },
      { role: 'assistant', text: 'First reply' },
      { role: 'user', text: 'Second question' },
      { role: 'assistant', text: 'Second reply' }
    ]
  });
  assert.deepEqual(turns.map(turn => turn.question), ['First question', 'Second question']);
  assert.deepEqual(turns.map(turn => turn.blocks), [
    [{ type: 'text', text: 'First reply' }],
    [{ type: 'text', text: 'Second reply' }]
  ]);
  assert.ok(turns.every(turn => turn.finished));
});

test('reads UTF-8 and SSE framing across byte boundaries, ignoring keepalives', async () => {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      const data = ':heartbeat\r\n\r\nevent: update\r\ndata: {"type":"text",\r\ndata: "text":"été 🌿"}\r\n\r\ndata:{"type":"done"}\n\n';
      for (const byte of new TextEncoder().encode(data)) controller.enqueue(Uint8Array.of(byte));
      controller.close();
    }
  });
  const result = [];
  for await (const event of readEvents(body)) result.push(event);
  assert.deepEqual(result, [{ type: 'text', text: 'été 🌿' }, { type: 'done' }]);
});

test('streams reasoning with nullable text and summary until the first answer token', () => {
  const turn = new Turn('Question');
  turn.apply({ type: 'reasoning', text: 'Checking', summary: null });
  turn.apply({ type: 'reasoning', text: null, summary: ' sources' });
  turn.apply({ type: 'reasoning', text: '.', summary: 'duplicate' });
  turn.apply({ type: 'reasoning', text: null, summary: null });
  turn.apply({ type: 'text', text: ' ' });
  const activity = turn.blocks[0];
  assert.equal(activity.expanded, true);
  assert.equal(activity.text, 'Checking sources.');
  turn.apply({ type: 'text', text: 'Answer' });
  assert.equal(activity.expanded, false);
  assert.deepEqual(turn.blocks[1], { type: 'text', text: 'Answer' });
});

test('keeps inputs and outcomes together when the same tool runs twice', () => {
  const success: ChatEvent = {
    type: 'tool_call', name: 'lookup', status: 'SUCCESS', input: '{"city":"Lyon"}', output: '42'
  };
  const failure: ChatEvent = {
    type: 'tool_call', name: 'lookup', status: 'FAILURE', input: '{"city":"Paris"}', output: 'Quota exceeded'
  };
  const turn = new Turn('Où ?');
  turn.apply(success);
  turn.apply(failure);
  turn.apply({ type: 'text', text: 'À Lyon' });
  assert.deepEqual(turn.blocks, [success, failure, { type: 'text', text: 'À Lyon' }]);

  const [restored] = sessionTurns({
    id: 'test',
    createdAt: 0,
    messages: [
      { role: 'user', text: 'Où ?' },
      { role: 'tool', toolCall: success },
      { role: 'tool', toolCall: failure },
      { role: 'assistant', text: 'À Lyon' }
    ]
  });
  assert.deepEqual(restored.blocks, turn.blocks);
});

test('a stream error keeps the partial answer visible', () => {
  const turn = new Turn('Question');
  turn.apply({ type: 'text', text: 'Début' });
  turn.apply({ type: 'error', text: 'Erreur' });
  assert.equal(turn.finished, true);
  assert.equal(turn.blocks.at(-1).text, 'Début');
  assert.equal(turn.error, 'Erreur');
});

test('keeps the order of reasoning, tools and streamed text', () => {
  const events: ChatEvent[] = [
    { type: 'reasoning', text: 'Préparation' },
    { type: 'text', text: 'Je vérifie.' },
    { type: 'tool_call', name: 'search', status: 'SUCCESS', input: '{}', output: '[]' },
    { type: 'text', text: 'Je compare.' },
    { type: 'reasoning', text: 'Comparaison' },
    { type: 'text', text: '  ' },
    { type: 'tool_call', name: 'read', status: 'SUCCESS', input: '{}', output: '42' },
    { type: 'text', text: 'Voici ' },
    { type: 'text', text: 'les prix.' },
    { type: 'done' }
  ];
  const turn = new Turn('Prix en PACA');
  events.forEach(event => turn.apply(event));
  assert.deepEqual(turn.blocks.map(block => block.type === 'tool_call' ? block.name : block.text),
    ['Préparation', 'Je vérifie.', 'search', 'Je compare.', 'Comparaison', 'read', 'Voici les prix.']);
  assert.equal(turn.blocks[4].expanded, false);
  assert.deepEqual(new Turn(turn.question, events).blocks, turn.blocks);
});
