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
  | { type: 'session'; sessionId: string }
  | { type: 'reasoning'; text: string | null; summary?: string | null }
  | ToolCall
  | { type: 'text'; text: string }
  | { type: 'done' }
  | { type: 'error'; text: string; code?: number };

export interface SessionDetails {
  id: string;
  createdAt: number;
  messages: (
    | { role: 'user' | 'assistant'; text: string }
    | { role: 'tool'; toolCall: ToolCall }
  )[];
}

export function sessionTurns(session: SessionDetails): Turn[] {
  const turns: Turn[] = [];
  for (const message of session.messages) {
    if (message.role === 'user') {
      turns.push(new Turn(message.text, []));
    } else {
      turns.at(-1)?.apply(message.role === 'tool' ? message.toolCall : { type: 'text', text: message.text });
    }
  }
  return turns;
}

type Block =
  | { type: 'reasoning'; text: string; expanded: boolean }
  | ToolCall
  | { type: 'text'; text: string };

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

  apply(event: ChatEvent) {
    const last = this.blocks.at(-1);
    switch (event.type) {
      case 'reasoning': {
        const fragment = event.text || event.summary;
        if (!fragment) break;
        if (last?.type === 'reasoning') last.text += fragment;
        else this.blocks.push({ type: 'reasoning', text: fragment, expanded: true });
        break;
      }
      case 'tool_call':
        if (last?.type === 'reasoning') last.expanded = false;
        this.blocks.push(event);
        break;
      case 'text':
        if (last?.type === 'text') last.text += event.text;
        else if (event.text.trim()) {
          if (last?.type === 'reasoning') last.expanded = false;
          this.blocks.push({ type: 'text', text: event.text });
        }
        break;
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
