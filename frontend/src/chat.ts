export interface Session {
  id: string;
  title: string;
  createdAt?: number;
}

export interface ChatEvent {
  type: 'session' | 'reasoning' | 'tool_start' | 'tool_end' | 'text' | 'done' | 'error';
  sessionId?: string;
  title?: string | null;
  code?: number;
  id?: string;
  text?: string | null;
  summary?: string | null;
  name?: string;
  intent?: string;
}

export interface SessionDetails {
  id: string;
  title: string | null;
  createdAt: number;
  messages: { role: 'user' | 'assistant'; text: string }[];
}

export function sessionTurns(session: SessionDetails): Turn[] {
  const turns: Turn[] = [];
  for (const message of session.messages) {
    if (message.role === 'user') {
      turns.push(new Turn(message.text, []));
    } else {
      turns.at(-1)?.apply({ type: 'text', text: message.text });
    }
  }
  return turns;
}

type Step =
  | { kind: 'reasoning'; text: string }
  | { kind: 'tool'; id?: string; name?: string; intent?: string; status: 'pending' | 'done' | 'failed' };

class Activity {
  readonly kind = 'activity';
  steps: Step[] = [];
  expanded = true;
  calls = 0;
}

type Block = Activity | { kind: 'text'; text: string };

// A model can announce an action, call tools, then speak again in the same turn.
export class Turn {
  question: string;
  blocks: Block[] = [new Activity()];
  error = '';
  finished = false;
  private pending = new Map<string | undefined, Step>();

  constructor(question: string, events?: ChatEvent[]) {
    this.question = question;
    if (events) {
      events.forEach(event => this.apply(event));
      this.finished = true;
    }
  }

  private activity(): Activity {
    const last = this.blocks.at(-1);
    if (last?.kind === 'activity') return last;
    const activity = new Activity();
    this.blocks.push(activity);
    return activity;
  }

  apply(event: ChatEvent) {
    const { type, id, text, name, intent } = event;
    switch (type) {
      case 'reasoning': {
        const fragment = text || event.summary;
        if (!fragment) break;
        const steps = this.activity().steps;
        const previous = steps.at(-1);
        if (previous?.kind === 'reasoning') previous.text += fragment;
        else steps.push({ kind: 'reasoning', text: fragment });
        break;
      }
      case 'tool_start': {
        const activity = this.activity();
        const tool: Step = { kind: 'tool', id, name, intent, status: 'pending' };
        activity.steps.push(tool);
        activity.calls++;
        this.pending.set(id, tool);
        break;
      }
      case 'tool_end': {
        const tool = this.pending.get(id);
        if (tool?.kind === 'tool') tool.status = text === 'failed' ? 'failed' : 'done';
        this.pending.delete(id);
        break;
      }
      case 'text': {
        if (!text) break;
        const last = this.blocks.at(-1);
        if (last?.kind === 'text') last.text += text;
        else {
          if (!text.trim()) break;
          if (last?.kind === 'activity') {
            if (last.steps.length) last.expanded = false;
            else this.blocks.pop();
          }
          this.blocks.push({ kind: 'text', text });
        }
        break;
      }
      case 'error':
        this.error = text || 'The response was interrupted.';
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
