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
      const turn = turns.at(-1);
      turn?.apply({ type: 'text', text: turn.answer ? '\n\n' + message.text : message.text });
    }
  }
  return turns;
}

type Step = ToolCall | { type: 'reasoning'; text: string } | { type: 'text'; text: string };

// A model can announce an action, call tools, then speak again in the same turn.
// Its last text is the answer. Everything before it is a step.
export class Turn {
  question: string;
  steps: Step[] = [];
  answer = '';
  expanded = true;
  error = '';
  finished = false;

  constructor(question: string, events?: ChatEvent[]) {
    this.question = question;
    if (events) {
      events.forEach(event => this.apply(event));
      this.finished = true;
    }
  }

  get calls(): number {
    return this.steps.filter(step => step.type === 'tool_call').length;
  }

  private add(step: Step) {
    if (this.answer) this.steps.push({ type: 'text', text: this.answer });
    this.answer = '';
    this.steps.push(step);
  }

  finish(error = '') {
    this.error = error;
    this.finished = true;
    if (!this.answer) this.expanded = true;
  }

  apply(event: ChatEvent) {
    switch (event.type) {
      case 'reasoning': {
        const fragment = event.text || event.summary;
        if (!fragment) break;
        const last = this.steps.at(-1);
        if (!this.answer && last?.type === 'reasoning') last.text += fragment;
        else if (fragment.trim()) this.add({ type: 'reasoning', text: fragment });
        break;
      }
      case 'tool_call':
        this.add(event);
        break;
      case 'text':
        if (this.answer) this.answer += event.text;
        else if (event.text.trim()) {
          if (!this.steps.some(step => step.type === 'text')) this.expanded = false;
          this.answer = event.text;
        }
        break;
      case 'error':
        this.finish(event.text || 'The response was interrupted.');
        break;
      case 'done':
        this.finish();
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
