import { ChatEvent, readEvents, Session, SessionDetails } from './chat';

const apiPrefix = '/api';
let expiryTimer: number | undefined;

function scheduleExpiry(response: Response): void {
  const expiresAt = Number(response.headers.get('X-Chat-Expires-At'));
  if (!expiresAt) return;
  window.clearTimeout(expiryTimer);

  // A 30-day cookie outlives the maximum browser timeout.
  const serverTime = Date.parse(response.headers.get('Date') ?? '') || Date.now();
  const deadline = Date.now() + expiresAt - serverTime;
  function checkExpiry(): void {
    const remaining = deadline - Date.now();
    if (remaining <= 0) location.reload();
    else expiryTimer = window.setTimeout(checkExpiry, Math.min(remaining, 2_147_483_647));
  }
  checkExpiry();
}

export async function listSessions(query = ''): Promise<Session[]> {
  const search = query ? '?' + new URLSearchParams({ query }) : '';
  const response = await fetch(`${apiPrefix}/sessions${search}`);
  if (!response.ok) throw new Error(response.statusText);
  scheduleExpiry(response);
  return response.json();
}

export async function getSession(sessionId: string): Promise<SessionDetails | null> {
  const response = await fetch(`${apiPrefix}/sessions/${encodeURIComponent(sessionId)}`);
  if (response.status === 404) return null;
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
  scheduleExpiry(response);
  yield* readEvents(response.body);
}
