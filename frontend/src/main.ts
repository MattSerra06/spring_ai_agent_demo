import { Component, ElementRef, signal, viewChild } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import * as api from './api';
import { Session, SessionDetails, sessionTurns, Turn } from './chat';
import { Icon } from './icon';
import { Markdown } from './markdown';

@Component({
  selector: 'app-root',
  imports: [Icon, Markdown],
  templateUrl: './app.html',
  host: { '[class.sidebar-open]': 'sidebar()', '(document:keydown.escape)': 'closeMobileMenu()' }
})
class App {
  readonly mobile = matchMedia('(max-width: 760px)');
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly editor = viewChild.required<ElementRef<HTMLTextAreaElement>>('editor');
  private readonly thread = viewChild.required<ElementRef<HTMLElement>>('thread');
  private currentRequest?: AbortController;
  private snackbarTimer?: number;
  private autoScroll = true;
  private scrollFrame = 0;

  readonly sidebar = signal(!this.mobile.matches);
  readonly sessions = signal<Session[]>(api.listSessions());
  readonly results = signal<Session[] | null>(null);
  readonly active = signal<Session | null>(null);
  readonly turns = signal<Turn[]>([]);
  readonly streaming = signal(false);
  readonly loading = signal(false);
  readonly snackbar = signal<{ message: string; question?: string } | null>(null);
  readonly draft = signal('');
  readonly date = new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'short' });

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
    if (this.mobile.matches) this.sidebar.set(false);
  }

  openSearch() {
    this.resetSearch();
    this.dialog().nativeElement.showModal();
  }

  resetSearch(): void {
    this.results.set(null);
  }

  async restoreSessions(input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    if (!file) return;
    this.dialog().nativeElement.close();
    input.value = '';
    try {
      const ids: unknown = JSON.parse(await file.text());
      const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
      if (!Array.isArray(ids) || !ids.length || !ids.every(id => typeof id === 'string' && uuid.test(id))) {
        this.showError('Choose a JSON file containing chat IDs.');
        return;
      }
      api.rememberSessions(ids);
      this.sessions.set(api.listSessions());
      await this.select(this.sessions()[0]);
    } catch {
      this.showError('Could not restore chats from this file.');
    }
  }

  async search(query: string): Promise<void> {
    const keyword = query.trim().toLowerCase();
    if (!keyword || this.loading()) return;
    this.loading.set(true);
    try {
      const sessions = await Promise.all(this.sessions().map(session => api.getSession(session.id)));
      this.results.set(sessions
        .filter((session): session is SessionDetails => session !== null)
        .filter(session => session.messages.some(message =>
          message.role === 'user' && message.text.toLowerCase().includes(keyword)))
        .map(session => this.summary(session)));
    } catch {
      this.dialog().nativeElement.close();
      this.showError('Could not search your sessions. Please try again.');
    } finally {
      this.loading.set(false);
    }
  }

  private summary(session: SessionDetails): Session {
    return { id: session.id, createdAt: session.createdAt, title: session.messages[0]?.text ?? 'New chat' };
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
      const selected = details ? this.summary(details) : null;
      if (selected) {
        this.sessions.update(sessions => sessions.map(item => item.id === selected.id ? selected : item));
      }
      this.active.set(selected);
      this.turns.set(details ? sessionTurns(details) : []);
      this.setDraft('');
      this.autoScroll = true;
      this.scroll();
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
    this.autoScroll = element.scrollHeight - element.scrollTop - element.clientHeight < 60;
  }

  private scroll() {
    if (!this.autoScroll || this.scrollFrame) return;
    this.scrollFrame = requestAnimationFrame(() => {
      this.scrollFrame = 0;
      const element = this.thread().nativeElement;
      if (this.autoScroll) element.scrollTop = element.scrollHeight;
    });
  }

  stop() {
    this.currentRequest?.abort();
  }

  async send(): Promise<void> {
    const question = this.draft().trim();
    if (!question || this.streaming() || this.loading()) return;
    this.dismissError();
    this.setDraft('');
    const turn = new Turn(question);
    this.turns.update(items => [...items, turn]);
    this.streaming.set(true);
    this.autoScroll = true;
    this.scroll();
    const { signal } = this.currentRequest = new AbortController();
    try {
      for await (const event of api.chat(this.active()?.id, question, signal)) {
        if (event.type === 'session') {
          if (!event.sessionId) throw new Error('Missing session ID');
          if (!this.active()) {
            const session: Session = { id: event.sessionId, title: question, createdAt: Date.now() };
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
      this.streaming.set(false);
      this.scroll();
    }
  }
}

bootstrapApplication(App).catch(console.error);
