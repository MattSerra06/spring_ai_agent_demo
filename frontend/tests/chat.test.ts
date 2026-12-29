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
      { role: 'assistant', text: null },
      { role: 'assistant', text: 'First reply' },
      { role: 'user', text: 'Second question' },
      { role: 'assistant', text: 'I will search.' },
      { role: 'assistant', text: 'Second reply' }
    ]
  });
  assert.deepEqual(turns.map(turn => turn.question), ['First question', 'Second question']);
  assert.deepEqual(turns.map(turn => turn.answer), ['First reply', 'I will search.\n\nSecond reply']);
  assert.ok(turns.every(turn => !turn.steps.length));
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
  assert.deepEqual(turn.steps, [{ type: 'reasoning', text: 'Checking sources.' }]);
  assert.equal(turn.expanded, true);
  turn.apply({ type: 'text', text: 'Answer' });
  assert.equal(turn.answer, 'Answer');
  assert.equal(turn.expanded, false);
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
  assert.deepEqual(turn.steps, [success, failure]);
  assert.equal(turn.calls, 2);
  assert.equal(turn.answer, 'À Lyon');
});

test('a stream error keeps the partial answer visible', () => {
  const turn = new Turn('Question');
  turn.apply({ type: 'text', text: 'Début' });
  turn.apply({ type: 'error', text: 'Erreur' });
  assert.equal(turn.finished, true);
  assert.equal(turn.answer, 'Début');
  assert.equal(turn.error, 'Erreur');
});

test('groups reasoning, tools and interim text before the final answer', () => {
  const events: ChatEvent[] = [
    { type: 'reasoning', text: 'Préparation' },
    { type: 'tool_call', name: 'search', status: 'SUCCESS', input: '{}', output: '[]' },
    { type: 'reasoning', text: 'Vérification' },
    { type: 'text', text: 'Je compare.' },
    { type: 'tool_call', name: 'read', status: 'SUCCESS', input: '{}', output: '42' },
    { type: 'text', text: '  ' },
    { type: 'reasoning', text: 'Comparaison' },
    { type: 'text', text: 'Voici ' },
    { type: 'text', text: 'les prix.' },
    { type: 'done' }
  ];
  const turn = new Turn('Prix en PACA');
  events.forEach(event => turn.apply(event));
  assert.deepEqual(turn.steps, [...events.slice(0, 5), events[6]]);
  assert.equal(turn.answer, 'Voici les prix.');
  assert.equal(turn.expanded, false);
});

test('keeps the steps open when the turn ends without a final answer', () => {
  const turn = new Turn('Question');
  turn.apply({ type: 'text', text: 'Je cherche.' });
  turn.apply({ type: 'tool_call', name: 'search', status: 'SUCCESS', input: '{}', output: '[]' });
  assert.equal(turn.expanded, false);
  turn.apply({ type: 'done' });
  assert.equal(turn.answer, '');
  assert.equal(turn.expanded, true);
});
