export interface Session {
  id: string;
  title: string;
  createdAt?: number;
}

interface ToolCall {
  type: 'tool_call';
  name: string;
  status: 'SUCCESS' | 'FAILURE';
  input: string;
  output: string;
}

export type ChatEvent =
  | { type: 'session'; sessionId: string; title: string | null }
  | { type: 'reasoning'; text: string | null; summary?: string | null }
  | ToolCall
  | { type: 'text'; text: string }
  | { type: 'done' }
  | { type: 'error'; text: string; code?: number };

export interface SessionDetails {
  id: string;
  title: string | null;
  createdAt: number;
  messages: { role: 'user' | 'assistant'; text: string | null }[];
}

export function sessionTurns(session: SessionDetails): Turn[] {
  const turns: Turn[] = [];
  for (const message of session.messages) {
    if (!message.text) continue;
    if (message.role === 'user') {
      turns.push(new Turn(message.text, []));
    } else {
      turns.at(-1)?.apply({ type: 'text', text: message.text });
    }
  }
  return turns;
}

interface Activity {
  type: 'activity';
  steps: (ToolCall | { type: 'reasoning'; text: string })[];
  toolCount: number;
}

type Block = Activity | { type: 'text'; text: string };

export class Turn {
  question: string;
  blocks: Block[] = [];
  error = '';
  finished = false;

  constructor(question: string, events?: ChatEvent[]) {
    this.question = question;
    if (events) {
      events.forEach(event => this.apply(event));
      this.finished = true;
    }
  }

  private activity(): Activity {
    const last = this.blocks.at(-1);
    if (last?.type === 'activity') return last;
    const activity: Activity = { type: 'activity', steps: [], toolCount: 0 };
    this.blocks.push(activity);
    return activity;
  }

  apply(event: ChatEvent) {
    switch (event.type) {
      case 'reasoning': {
        const fragment = event.text || event.summary;
        if (!fragment) break;
        const steps = this.activity().steps;
        const last = steps.at(-1);
        if (last?.type === 'reasoning') last.text += fragment;
        else steps.push({ type: 'reasoning', text: fragment });
        break;
      }
      case 'tool_call': {
        const activity = this.activity();
        activity.steps.push(event);
        activity.toolCount++;
        break;
      }
      case 'text': {
        const last = this.blocks.at(-1);
        if (last?.type === 'text') last.text += event.text;
        else if (event.text.trim()) this.blocks.push({ type: 'text', text: event.text });
        break;
      }
      case 'error':
        this.error = event.text || 'The response was interrupted.';
        this.finished = true;
        break;
      case 'done':
        this.finished = true;
        break;
    }
  }
}

export async function* readEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<ChatEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) return;
      // A network chunk can split UTF-8 characters, lines and even the CR/LF delimiter.
      const frames = (buffer + decoder.decode(value, { stream: true })).split(/\r?\n\r?\n/);
      buffer = frames.pop()!;
      for (const frame of frames) {
        const data = frame.split(/\r?\n/)
          .filter(line => line.startsWith('data:'))
          .map(line => line.slice(5)).join('\n');
        if (data.trim()) yield JSON.parse(data);
      }
    }
  } finally {
    await reader.cancel();
  }
}
