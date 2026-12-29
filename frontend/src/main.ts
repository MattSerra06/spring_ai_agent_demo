import { Component, computed, ElementRef, signal, viewChild } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import * as api from './api';
import { Session, sessionTurns, Turn } from './chat';
import { Icon } from './icon';
import { Markdown } from './markdown';
import { Pistou } from './pistou';
import type { Mood } from './sprite';
import { topics } from './topics';

@Component({
  selector: 'app-root',
  imports: [Icon, Markdown, Pistou],
  templateUrl: './app.html',
  host: { '[class.sidebar-open]': 'sidebar()', '(document:keydown.escape)': 'closeMobileMenu()' }
})
class App {
  readonly mobile = matchMedia('(max-width: 760px)');
  private readonly shortScreen = matchMedia('(max-height: 719px)');
  private readonly editor = viewChild.required<ElementRef<HTMLTextAreaElement>>('editor');
  private readonly thread = viewChild.required<ElementRef<HTMLElement>>('thread');
  private currentRequest?: AbortController;
  private snackbarTimer?: number;
  private happyTimer?: number;
  private scrollFrame = 0;

  readonly sidebar = signal(!this.mobile.matches);
  readonly sessions = signal<Session[]>([]);
  readonly pendingDeletion = signal<Session | null>(null);
  readonly active = signal<Session | null>(null);
  readonly turns = signal<Turn[]>([]);
  readonly streaming = signal(false);
  readonly loading = signal(false);
  readonly snackbar = signal<{ message: string; question?: string } | null>(null);
  readonly draft = signal('');
  readonly autoScroll = signal(true);
  readonly listening = signal(false);
  private readonly happy = signal(false);
  private readonly short = signal(this.shortScreen.matches);
  readonly date = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
  readonly longDate = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

  readonly topics = topics;
  readonly remainingTopics = computed(() =>
    topics.filter(topic => !this.turns().some(turn => turn.question === topic.question)));
  readonly pistouSize = computed(() => this.turns().length ? 81 : this.short() ? 108 : 162);
  readonly mood = computed<Mood>(() => {
    if (!this.streaming()) return this.happy() ? 'happy' : this.listening() ? 'listening' : 'idle';
    const block = this.turns().at(-1)?.blocks.at(-1);
    if (block?.type === 'text') return 'talking';
    return block?.steps.at(-1)?.type === 'tool_call' ? 'tool' : 'thinking';
  });

  async ngOnInit(): Promise<void> {
    this.shortScreen.addEventListener('change', () => this.short.set(this.shortScreen.matches));
    this.loading.set(true);
    try {
      this.sessions.set(await api.listSessions());
    } catch {
      this.showError('Could not load chat history. Reload to try again.');
    } finally {
      this.loading.set(false);
    }
  }

  private showError(message: string, question?: string): void {
    this.dismissError();
    this.snackbar.set({ message, question });
    this.snackbarTimer = window.setTimeout(() => this.dismissError(), 8000);
  }

  dismissError(): void {
    window.clearTimeout(this.snackbarTimer);
    this.snackbar.set(null);
  }

  closeMobileMenu() {
    if (this.mobile.matches && !this.pendingDeletion()) this.sidebar.set(false);
  }

  async restoreSessions(input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    if (!file) return;
    input.value = '';
    try {
      const ids: unknown = JSON.parse(await file.text());
      const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
      if (!Array.isArray(ids) || !ids.length || !ids.every(id => typeof id === 'string' && uuid.test(id))) {
        this.showError('Choose a JSON file containing chat IDs.');
        return;
      }
      api.rememberSessions(ids);
      this.sessions.set(await api.listSessions());
      const restored = this.sessions().find(session => ids.includes(session.id));
      if (restored) await this.select(restored);
      else this.showError('No available chats found in this file.');
    } catch {
      this.showError('Could not restore chats from this file.');
    }
  }

  async deleteSession(session: Session): Promise<void> {
    this.loading.set(true);
    try {
      await api.deleteSession(session.id);
      this.sessions.update(sessions => sessions.filter(item => item.id !== session.id));
    } catch {
      this.showError('Could not delete this chat. Please try again.');
      return;
    } finally {
      this.loading.set(false);
    }
    if (this.active()?.id === session.id) await this.select(null);
  }

  async select(session: Session | null): Promise<void> {
    if (this.streaming() || this.loading()) return;
    this.closeMobileMenu();
    this.dismissError();
    this.loading.set(true);
    try {
      const details = session ? await api.getSession(session.id) : null;
      if (session && !details) {
        this.showError('Could not open this chat. Your history is unchanged.');
        return;
      }
      this.active.set(session);
      this.turns.set(details ? sessionTurns(details) : []);
      this.setDraft('');
      this.followLatest();
    } catch {
      this.showError('Could not open this chat. Please try again.');
    } finally {
      this.loading.set(false);
    }
  }

  setDraft(value: string) {
    const field = this.editor().nativeElement;
    this.draft.set(value);
    field.value = value;
    this.resize(field);
    if (!this.mobile.matches || value) field.focus();
  }

  resize(field: HTMLTextAreaElement) {
    field.style.height = 'auto';
    field.style.height = field.scrollHeight + 'px';
  }

  keydown(event: KeyboardEvent) {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      void this.send();
    }
  }

  follow(element: HTMLElement) {
    this.autoScroll.set(element.scrollHeight - element.scrollTop - element.clientHeight < 60);
  }

  followLatest() {
    this.autoScroll.set(true);
    this.scroll();
  }

  private scroll() {
    if (!this.autoScroll() || this.scrollFrame) return;
    this.scrollFrame = requestAnimationFrame(() => {
      this.scrollFrame = 0;
      const element = this.thread().nativeElement;
      if (this.autoScroll()) element.scrollTop = this.turns().length ? element.scrollHeight : 0;
    });
  }

  stop() {
    this.currentRequest?.abort();
  }

  async send(message = this.draft()): Promise<void> {
    const question = message.trim();
    if (!question || this.streaming() || this.loading()) return;
    this.dismissError();
    if (message === this.draft()) this.setDraft('');
    this.listening.set(false);
    const turn = new Turn(question);
    this.turns.update(items => [...items, turn]);
    this.streaming.set(true);
    this.followLatest();
    const { signal } = this.currentRequest = new AbortController();
    try {
      for await (const event of api.chat(this.active()?.id, question, signal)) {
        if (event.type === 'session') {
          if (!event.sessionId) throw new Error('Missing session ID');
          if (!this.active()) {
            const session: Session = { id: event.sessionId, title: event.title ?? question, createdAt: Date.now() };
            this.sessions.update(sessions => [session, ...sessions]);
            this.active.set(session);
            api.rememberSessions([session.id]);
          }
          continue;
        }
        turn.apply(event);
        this.turns.update(items => [...items]);
        this.scroll();
        if (turn.finished) break;
      }
    } catch {
      // A broken connection and an early EOF both leave an incomplete turn.
    } finally {
      if (!turn.finished) {
        turn.error = signal.aborted ? 'Response stopped.' : 'Connection lost. Please try again.';
        turn.finished = true;
      }
      if (turn.error) this.showError(turn.error, question);
      else this.celebrate();
      this.streaming.set(false);
      this.scroll();
    }
  }

  private celebrate(): void {
    window.clearTimeout(this.happyTimer);
    this.happy.set(true);
    this.happyTimer = window.setTimeout(() => this.happy.set(false), 1700);
  }
}

bootstrapApplication(App).catch(console.error);
