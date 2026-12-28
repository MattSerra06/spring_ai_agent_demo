import { Component, ElementRef, signal, viewChild } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import * as api from './api';
import { Session, Turn } from './chat';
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
  private autoScroll = true;
  private scrollFrame = 0;

  readonly sidebar = signal(!this.mobile.matches);
  readonly sessions = signal<Session[]>([]);
  readonly results = signal<Session[] | null>(null);
  readonly active = signal<Session | null>(null);
  readonly turns = signal<Turn[]>([]);
  readonly streaming = signal(false);
  readonly draft = signal('');
  readonly date = new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'short' });

  closeMobileMenu() {
    if (this.mobile.matches) this.sidebar.set(false);
  }

  openSearch() {
    this.resetSearch();
    this.dialog().nativeElement.showModal();
  }

  resetSearch() {
    this.results.set(null);
  }

  search(query: string) {
    if (query.trim()) this.results.set(api.sessions(query.trim()));
  }

  select(session: Session | null) {
    this.closeMobileMenu();
    if (this.streaming()) return;
    this.active.set(session);
    const history = session ? api.history(session.id) : [];
    this.turns.set(history.map(item => new Turn(item.question, item.events)));
    this.setDraft('');
    this.autoScroll = true;
    this.scroll();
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

  async send() {
    const question = this.draft().trim();
    if (!question || this.streaming()) return;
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
          const sessions = api.sessions();
          this.sessions.set(sessions);
          this.active.set(sessions.find(item => item.id === event.sessionId) ?? null);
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
      this.streaming.set(false);
      this.scroll();
    }
  }
}

bootstrapApplication(App).catch(console.error);
