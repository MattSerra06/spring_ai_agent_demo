import { ChatEvent, readEvents, Session, SessionDetails } from './chat';

const chatUrl = '/api/chat';
const sessionsKey = 'chat.sessionIds';

function savedIds(): string[] {
  return JSON.parse(localStorage.getItem(sessionsKey) ?? '[]');
}

export function rememberSessions(ids: string[]): void {
  localStorage.setItem(sessionsKey, JSON.stringify([...new Set([...ids, ...savedIds()])]));
}

export async function listSessions(): Promise<Session[]> {
  const ids = savedIds();
  if (!ids.length) return [];
  const response = await fetch(`${chatUrl}/summaries`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(ids)
  });
  if (!response.ok) throw new Error(response.statusText);
  const sessions: Session[] = await response.json();
  if (sessions.length < ids.length) {
    const available = new Set(sessions.map(session => session.id));
    const removed = new Set(ids.filter(id => !available.has(id)));
    localStorage.setItem(sessionsKey, JSON.stringify(savedIds().filter(id => !removed.has(id))));
  }
  return sessions;
}

export async function deleteSession(sessionId: string): Promise<void> {
  const response = await fetch(`${chatUrl}/${encodeURIComponent(sessionId)}`, { method: 'DELETE' });
  if (!response.ok) throw new Error(response.statusText);
  localStorage.setItem(sessionsKey, JSON.stringify(savedIds().filter(id => id !== sessionId)));
}

export async function getSession(sessionId: string): Promise<SessionDetails | null> {
  const response = await fetch(`${chatUrl}/${encodeURIComponent(sessionId)}`);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(response.statusText);
  return response.json();
}

export async function* chat(sessionId: string | undefined, message: string, signal: AbortSignal): AsyncGenerator<ChatEvent> {
  const response = await fetch(chatUrl, {
    method: 'POST',
    headers: { Accept: 'text/event-stream', 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, sessionId }),
    signal
  });
  if (response.status === 404) {
    yield { type: 'error', code: 404, text: 'Could not resume this chat. Try again or start a new one.' };
    return;
  }
  if (!response.ok || !response.body) throw new Error(response.statusText);
  yield* readEvents(response.body);
}
