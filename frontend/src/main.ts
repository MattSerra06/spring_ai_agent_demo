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
  private searchVersion = 0;
  private autoScroll = true;
  private scrollFrame = 0;

  readonly sidebar = signal(!this.mobile.matches);
  readonly sessions = signal<Session[]>([]);
  readonly results = signal<Session[] | null>(null);
  readonly active = signal<Session | null>(null);
  readonly turns = signal<Turn[]>([]);
  readonly streaming = signal(false);
  readonly loading = signal(false);
  readonly sessionError = signal('');
  readonly draft = signal('');
  readonly date = new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'short' });

  ngOnInit(): Promise<void> {
    return this.loadSessions();
  }

  private async loadSessions(): Promise<void> {
    this.loading.set(true);
    try {
      this.sessions.set(await api.listSessions());
    } catch {
      this.sessionError.set('Could not load your sessions. Please reload the page.');
    } finally {
      this.loading.set(false);
    }
  }

  closeMobileMenu() {
    if (this.mobile.matches) this.sidebar.set(false);
  }

  openSearch() {
    this.resetSearch();
    this.dialog().nativeElement.showModal();
  }

  resetSearch(): void {
    this.searchVersion++;
    this.results.set(null);
  }

  async search(query: string): Promise<void> {
    if (!query.trim()) return;
    const requestVersion = ++this.searchVersion;
    try {
      const matches: Session[] = await api.listSessions(query.trim());
      if (requestVersion === this.searchVersion) this.results.set(matches);
    } catch {
      if (requestVersion !== this.searchVersion) return;
      this.dialog().nativeElement.close();
      this.sessionError.set('Could not search your sessions. Please try again.');
    }
  }

  async select(session: Session | null): Promise<void> {
    if (this.streaming() || this.loading()) return;
    this.closeMobileMenu();
    this.sessionError.set('');
    this.loading.set(true);
    try {
      const details: SessionDetails | null = session ? await api.getSession(session.id) : null;
      if (session && !details) {
        await this.resetSessions();
        return;
      }
      this.active.set(session);
      this.turns.set(details ? sessionTurns(details) : []);
      this.setDraft('');
      this.autoScroll = true;
      this.scroll();
    } catch {
      this.sessionError.set('Could not open this session. Please reload the page.');
    } finally {
      this.loading.set(false);
    }
  }

  private resetSessions(): Promise<void> {
    this.resetSearch();
    this.active.set(null);
    this.sessions.set([]);
    this.turns.set([]);
    this.sessionError.set('Session unavailable. Start a new chat.');
    return this.loadSessions();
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
    this.sessionError.set('');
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
          if (this.active()) continue;
          if (!event.sessionId) throw new Error('Missing session ID');
          const title = Array.from(question).slice(0, 100).join('');
          const session: Session = { id: event.sessionId, title, createdAt: Date.now() };
          this.sessions.update(sessions => [session, ...sessions]);
          this.active.set(session);
          continue;
        }
        if (event.type === 'error' && event.code === 404) {
          await this.resetSessions();
          this.setDraft(question);
          return;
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
      this.streaming.set(false);
      this.scroll();
    }
  }
}

bootstrapApplication(App).catch(console.error);
