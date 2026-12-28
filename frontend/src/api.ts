import { ChatEvent, readEvents, Session, SessionDetails } from './chat';

const apiPrefix = '/api';
const sessionsKey = 'chat.sessionIds';

function savedIds(): string[] {
  return JSON.parse(localStorage.getItem(sessionsKey) ?? '[]');
}

export function rememberSession(sessionId: string): void {
  localStorage.setItem(sessionsKey, JSON.stringify([sessionId, ...savedIds()]));
}

export function forgetSession(sessionId: string): void {
  localStorage.setItem(sessionsKey, JSON.stringify(savedIds().filter(id => id !== sessionId)));
}

export function listSessions(): Session[] {
  const ids = savedIds();
  return ids.map((id, index) => ({ id, title: `Chat ${ids.length - index}` }));
}

export async function getSession(sessionId: string): Promise<SessionDetails | null> {
  const response = await fetch(`${apiPrefix}/sessions/${encodeURIComponent(sessionId)}`);
  if (response.status === 404) {
    forgetSession(sessionId);
    return null;
  }
  if (!response.ok) throw new Error(response.statusText);
  return response.json();
}

export async function* chat(sessionId: string | undefined, message: string, signal: AbortSignal): AsyncGenerator<ChatEvent> {
  const response = await fetch(`${apiPrefix}/chat`, {
    method: 'POST',
    headers: { Accept: 'text/event-stream', 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, sessionId }),
    signal
  });
  if (response.status === 404) {
    yield { type: 'error', code: 404, text: 'Session unavailable. Start a new chat.' };
    return;
  }
  if (!response.ok || !response.body) throw new Error(response.statusText);
  yield* readEvents(response.body);
}
