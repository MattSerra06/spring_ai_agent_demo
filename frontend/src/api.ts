import { HistoryItem, readEvents, Session, ChatEvent } from './chat';

const drafts = new Map<string, { session: Session; history: HistoryItem[] }>();

export function sessions(query = ''): Session[] {
  return [...drafts.values()]
    .filter(draft => draft.history.some(turn => turn.question.toLowerCase().includes(query.toLowerCase())))
    .map(draft => draft.session)
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export function history(id: string): HistoryItem[] {
  return drafts.get(id)?.history ?? [];
}

export async function* chat(sessionId: string | undefined, message: string, signal: AbortSignal) {
  const response = await fetch('/api/chat', {
    method: 'POST',
    headers: { Accept: 'text/event-stream', 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, sessionId }),
    signal
  });
  if (response.status === 404) {
    yield { type: 'error', text: 'Session unavailable. Start a new chat.' } as const;
    return;
  }
  if (!response.ok || !response.body) throw new Error(response.statusText);

  const events: ChatEvent[] = [];
  for await (const event of readEvents(response.body)) {
    if (event.type === 'session') {
      const id = event.sessionId;
      if (!id) throw new Error('Missing session ID');
      const turns = history(id);
      turns.push({ question: message, events });
      drafts.set(id, { session: { id, title: turns[0].question, updatedAt: Date.now() }, history: turns });
    } else {
      events.push(event);
    }
    yield event;
  }
}
