import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readEvents, sessionTurns, Turn, type ChatEvent } from '../src/chat.ts';

test('restores a session as completed turns in message order', () => {
  const turns = sessionTurns({
    id: 'test',
    title: 'First question',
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
    [{ kind: 'text', text: 'First reply' }],
    [{ kind: 'text', text: 'Second reply' }]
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
  assert.deepEqual(activity.steps, [{ kind: 'reasoning', text: 'Checking sources.' }]);
  turn.apply({ type: 'text', text: 'Answer' });
  assert.equal(activity.expanded, false);
  assert.deepEqual(turn.blocks[1], { kind: 'text', text: 'Answer' });
});

test('groups reasoning in order, preserving concurrent calls, their intents and outcomes on replay', () => {
  const events: ChatEvent[] = [
    { type: 'reasoning', text: 'pre' },
    { type: 'reasoning', text: 'mier' },
    { type: 'tool_start', name: 'lookup', id: 'a', intent: 'Chercher Lyon' },
    { type: 'tool_start', name: 'lookup', id: 'b', intent: 'Chercher Paris' },
    { type: 'tool_end', id: 'b', text: 'failed' },
    { type: 'tool_end', id: 'a' },
    { type: 'reasoning', text: 'ensuite' }
  ];
  const turn = new Turn('Où ?');
  events.forEach(event => turn.apply(event));
  assert.equal(turn.blocks[0].expanded, true);
  assert.deepEqual(turn.blocks[0].steps, [
    { kind: 'reasoning', text: 'premier' },
    { kind: 'tool', name: 'lookup', id: 'a', intent: 'Chercher Lyon', status: 'done' },
    { kind: 'tool', name: 'lookup', id: 'b', intent: 'Chercher Paris', status: 'failed' },
    { kind: 'reasoning', text: 'ensuite' }
  ]);
  turn.apply({ type: 'text', text: 'À ' });
  assert.equal(turn.blocks[0].expanded, false);
  turn.blocks[0].expanded = true;
  turn.apply({ type: 'text', text: 'Lyon' });
  assert.equal(turn.blocks[0].expanded, true);
  assert.equal(turn.blocks.at(-1).text, 'À Lyon');
  const replay = new Turn(turn.question, [...events, { type: 'text', text: 'À Lyon' }]);
  assert.deepEqual(replay.blocks[0].steps, turn.blocks[0].steps);
  assert.equal(replay.blocks[0].expanded, false);
});

test('a stream error keeps the partial answer visible', () => {
  const turn = new Turn('Question');
  turn.apply({ type: 'text', text: 'Début' });
  turn.apply({ type: 'error', text: 'Erreur' });
  assert.equal(turn.finished, true);
  assert.equal(turn.blocks.at(-1).text, 'Début');
  assert.equal(turn.error, 'Erreur');
});

test('interleaves announcements, tool batches and replies in live and saved turns', () => {
  const events: ChatEvent[] = [
    { type: 'reasoning', text: 'Préparation' },
    { type: 'text', text: 'Je vérifie.' },
    { type: 'tool_start', name: 'search', id: '1' },
    { type: 'tool_end', id: '1' },
    { type: 'text', text: 'Je compare.' },
    { type: 'tool_start', name: 'read', id: '2' },
    { type: 'reasoning', text: 'Comparaison' },
    { type: 'text', text: '  ' },
    { type: 'text', text: 'Voici ' },
    { type: 'tool_end', id: '2' },
    { type: 'text', text: 'les prix.' },
    { type: 'done' }
  ];
  const turn = new Turn('Prix en PACA');
  events.slice(0, 8).forEach(event => turn.apply(event));
  assert.equal(turn.blocks[4].expanded, true);
  assert.equal(turn.blocks[2].expanded, false);
  events.slice(8).forEach(event => turn.apply(event));
  assert.deepEqual(turn.blocks.map(b => b.kind === 'text' ? b.text : b.steps.map(s => s.name ?? s.text)),
    [['Préparation'], 'Je vérifie.', ['search'], 'Je compare.', ['read', 'Comparaison'], 'Voici les prix.']);
  assert.equal(turn.blocks[4].steps[0].status, 'done');
  assert.equal(turn.blocks[4].expanded, false);
  assert.deepEqual(new Turn(turn.question, events).blocks, turn.blocks);
});
