import { Component, computed, DestroyRef, effect, ElementRef, inject, input, signal, untracked } from '@angular/core';
import { draw, GRID, Mood, MOODS, Pose } from './sprite';

type Frame = [change: Partial<Pose>, milliseconds: number];
type Track = 'body' | 'lid' | 'sprout' | 'scarf' | 'breath' | 'breeze' | 'dots' | 'blush' | 'gaze' | 'release' | 'mood';

const SLEEP_DELAY = 60_000;
const LABELS: Record<Mood, string> = {
  idle: 'Pistou', listening: 'Pistou is listening', thinking: 'Pistou is thinking', tool: 'Pistou is using a tool',
  talking: 'Pistou is replying', happy: 'Pistou is happy', shy: 'Pistou is shy', asleep: 'Pistou is asleep'
};

// Every way to hide in the scarf when someone pets Pistou. The last pose is the one to show without motion.
const SNUG: Pose = MOODS.shy;
const TIGHT: Pose = { ...SNUG, eyes: 'tight', faceY: -3, sink: 3, scarf: 0 };
const PEEK: Pose = { ...SNUG, eyes: 'open', lid: 'half', sink: 5, sprout: 0 };
const HIDDEN: Pose = { ...SNUG, faceY: 0, sink: 9, scarf: 0 };
const lean = (pose: Pose, side: number): Pose => ({ ...pose, sway: side, sprout: side, scarf: side < 0 ? 0 : 1 });
const tremble = (times: number): Frame[] =>
  Array(times).fill([[lean(TIGHT, -1), 70], [lean(TIGHT, 1), 70]]).flat();
const REACTIONS: Frame[][] = [
  [[{ ...SNUG, sink: 5, scarf: 0 }, 90], [SNUG, 420], [lean(SNUG, -1), 280], [SNUG, 160], [lean(SNUG, 1), 280], [SNUG, 160],
    [lean(SNUG, -1), 280], [SNUG, 600]],
  [[{ ...TIGHT, sink: 4 }, 90], [TIGHT, 260], ...tremble(5), [TIGHT, 320], ...tremble(3), [TIGHT, 420]],
  [[{ ...HIDDEN, sink: 6 }, 80], [HIDDEN, 620], [{ ...PEEK, sink: 7 }, 90], [PEEK, 620], [{ ...PEEK, lid: 'closed' }, 90],
    [{ ...PEEK, lookX: 1, sprout: 1 }, 420], [{ ...PEEK, lid: 'closed' }, 90], [PEEK, 560]]
];

const between = (min: number, max: number) => min + Math.random() * (max - min);
const pick = <T>(items: T[]) => items[Math.floor(Math.random() * items.length)];

@Component({
  selector: 'app-pistou',
  template: `
    <svg [attr.width]="size()" [attr.height]="size()" shape-rendering="crispEdges" role="img" [attr.aria-label]="label()">
      <g [attr.transform]="placement()">
        @for (layer of layers(); track $index) { <path [attr.fill]="layer.fill" [attr.d]="layer.path"/> }
      </g>
    </svg>
  `
})
export class Pistou {
  readonly size = input.required<number>();
  readonly mood = input.required<Mood>();

  private readonly element: HTMLElement = inject(ElementRef).nativeElement;
  private readonly darkScheme = matchMedia('(prefers-color-scheme: dark)');
  private readonly reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly dark = signal(this.darkScheme.matches);
  private readonly asleep = signal(false);
  private readonly petted = signal(false);
  private readonly pose = signal<Pose>(MOODS.idle);
  // Each track runs one timer, so blinking never interrupts a head movement.
  private readonly timers = new Map<Track, number>();
  private sleepTimer = 0;
  private current?: Mood;
  private following = false;
  private target = { x: 0, y: 0 };
  private lastSide = 0;
  private lastGesture = '';
  private lastReaction?: Frame[];

  private readonly shown = computed<Mood>(() => {
    const mood = this.mood();
    if (this.petted()) return 'shy';
    return this.asleep() && (mood === 'idle' || mood === 'listening') ? 'asleep' : mood;
  });
  readonly label = computed(() => LABELS[this.shown()]);
  readonly layers = computed(() => draw(this.pose(), this.dark()));

  constructor() {
    effect(() => {
      const mood = this.shown();
      untracked(() => this.start(mood));
    });
    effect(() => {
      this.mood();
      untracked(() => this.stayAwake());
    });
    const listeners = new AbortController();
    const { signal } = listeners;
    const restart = () => this.start(this.shown(), true);
    this.darkScheme.addEventListener('change', () => this.dark.set(this.darkScheme.matches), { signal });
    this.reducedMotion.addEventListener('change', restart, { signal });
    document.addEventListener('visibilitychange', restart, { signal });
    window.addEventListener('pointermove', event => this.follow(event), { signal, passive: true });
    for (const type of ['pointermove', 'pointerdown', 'keydown', 'wheel']) {
      window.addEventListener(type, () => this.stayAwake(), { signal, passive: true });
    }
    inject(DestroyRef).onDestroy(() => {
      listeners.abort();
      window.clearTimeout(this.sleepTimer);
      this.stop();
    });
  }

  // One grid pixel always covers a whole number of screen pixels.
  placement(): string {
    const ratio = window.devicePixelRatio || 1;
    const cell = Math.max(1, Math.floor(this.size() * ratio / GRID)) / ratio;
    const offset = Math.floor((this.size() - cell * GRID) / 2 * ratio) / ratio;
    return `translate(${offset} ${offset}) scale(${cell})`;
  }

  pet(): void {
    this.petted.set(true);
  }

  private stayAwake(): void {
    window.clearTimeout(this.sleepTimer);
    this.sleepTimer = window.setTimeout(() => this.asleep.set(true), SLEEP_DELAY);
    this.asleep.set(false);
  }

  private set(change: Partial<Pose>): void {
    this.pose.update(pose => ({ ...pose, ...change }));
  }

  private stop(...tracks: Track[]): void {
    for (const track of tracks.length ? tracks : [...this.timers.keys()]) {
      window.clearTimeout(this.timers.get(track));
      this.timers.delete(track);
    }
  }

  private after(track: Track, milliseconds: number, action: () => void): void {
    this.stop(track);
    this.timers.set(track, window.setTimeout(() => {
      this.timers.delete(track);
      action();
    }, milliseconds));
  }

  private play(track: Track, frames: Frame[], done?: () => void): void {
    const [frame, ...rest] = frames;
    if (!frame) return done?.();
    this.set(frame[0]);
    this.after(track, frame[1], () => this.play(track, rest, done));
  }

  private start(mood: Mood, immediately = !this.current): void {
    if (mood === this.current && !immediately) return;
    const previous = this.current;
    const rest = MOODS[mood];
    this.current = mood;
    this.following = false;
    this.stop();
    if (mood === 'shy') return this.hide();
    if (document.hidden || this.reducedMotion.matches) return this.pose.set(rest);

    const live = () => {
      this.animate(mood);
      this.breeze();
      this.breathe();
      if (rest.eyes === 'open') this.scheduleBlink();
      this.after('blush', 700, () => this.set({ blush: 0 }));
    };
    if (immediately) {
      this.pose.set(rest);
      return live();
    }
    // Change accessories while the eyes are closed.
    const slow = mood === 'asleep' || previous === 'asleep' ? 240 : 60;
    const { magnifier, bubble } = this.pose();
    const opening: Frame[] = rest.eyes === 'open'
      ? [[{ lid: 'half', bubble: Math.min(rest.bubble, 2), voice: Math.min(rest.voice, 1) }, slow]] : [];
    const shy = previous === 'shy';
    this.play('mood', [
      shy ? [{ ...MOODS.idle, lid: 'closed', sink: 2, blush: 1, puff: 1 }, 110]
        : [{ eyes: 'open', lid: 'half', mouth: 'none', jump: 0, lensLarge: false, voice: 0,
          magnifier: Math.min(magnifier, 1), bubble: Math.min(bubble, 2) }, slow],
      [{ ...rest, blush: shy ? 1 : 0, eyes: 'open', lid: 'closed', mouth: rest.voice ? 'smile' : rest.mouth, voice: 0, dots: 0,
        magnifier: Math.min(rest.magnifier, 1), bubble: Math.min(rest.bubble, 1) }, 100],
      ...opening,
      [{ lid: '', eyes: rest.eyes, mouth: rest.mouth, magnifier: rest.magnifier, bubble: rest.bubble, voice: rest.voice }, 40]
    ], live);
  }

  private hide(): void {
    const reaction = this.lastReaction = pick(REACTIONS.filter(item => item !== this.lastReaction));
    const done = () => this.petted.set(false);
    if (document.hidden || this.reducedMotion.matches) {
      this.set(reaction[reaction.length - 1][0]);
      return this.after('mood', 2500, done);
    }
    this.play('mood', [
      [{ ...MOODS.idle, lid: 'half', sink: 1, blush: 1 }, 90],
      [{ lid: 'closed', sink: 2, sprout: 2, puff: 1 }, 90],
      ...reaction
    ], done);
  }

  private animate(mood: Mood): void {
    switch (mood) {
      case 'idle': return this.idle();
      case 'listening': return this.listen();
      case 'thinking': return this.think();
      case 'tool': return this.search();
      case 'talking': return this.talk();
      case 'happy': return this.celebrate();
    }
  }

  // The sprout and the scarf follow the head with a short delay.
  private sway(side: number, delay = 0): void {
    const { sprout } = MOODS[this.current!];
    this.after('sprout', delay, () => this.play('sprout', [[{ sprout: -side }, 170], [{ sprout: side }, 130], [{ sprout }, 0]]));
    this.after('scarf', delay + 110, () => this.play('scarf', [[{ scarf: 0 }, 170], [{ scarf: 1 }, 0]]));
  }

  private breeze(): void {
    this.after('breeze', between(8000, 15000), () => {
      const { scarf } = MOODS[this.current!];
      if (!this.timers.has('scarf')) {
        this.play('scarf', [[{ scarf: 0 }, 160], [{ scarf: 1 }, 140], [{ scarf: 0 }, 160], [{ scarf: 1 }, 140], [{ scarf: 2 }, 180],
          [{ scarf }, 0]]);
      }
      if (!this.timers.has('sprout') && this.current !== 'asleep') {
        this.after('sprout', 120, () => this.play('sprout', [[{ sprout: -1 }, 420], [{ sprout: 0 }, 0]]));
      }
      this.breeze();
    });
  }

  private breathe(): void {
    const [high, low] = this.current === 'asleep' ? [2600, 3400] : [1900, 2600];
    const { sprout } = MOODS[this.current!];
    const breath = (value: number) => {
      this.set({ breath: value });
      if (!this.timers.has('sprout') && this.pose().sprout === sprout && sprout !== 1) {
        this.play('sprout', [[{ sprout: value ? 2 : 3 }, 110], [{ sprout }, 0]]);
      }
      this.after('breath', value ? high : low, () => breath(value ? 0 : -1));
    };
    this.after('breath', between(600, 1600), () => breath(-1));
  }

  private scheduleBlink(): void {
    this.after('lid', between(2400, 6400), () => this.blink(Math.random() < 0.22));
  }

  private blink(twice = false): void {
    const once: Frame[] = [[{ lid: 'half' }, 50], [{ lid: 'closed' }, 90], [{ lid: 'half' }, 50]];
    this.play('lid', twice ? [...once, [{ lid: '' }, 130], ...once] : once, () => {
      this.set({ lid: '' });
      this.scheduleBlink();
    });
  }

  private idle(): void {
    this.after('body', between(2400, 5200), () => {
      if (this.following) return this.idle();
      const side = Math.random() < 0.75 ? -(this.lastSide || pick([-1, 1])) : this.lastSide || 1;
      const chance = Math.random();
      const gesture = chance < 0.34 ? 'look' : chance < 0.66 ? 'turn' : chance < 0.78 ? 'up' : chance < 0.88 ? 'down' : 'tilt';
      if (gesture === this.lastGesture) return this.idle();
      this.lastGesture = gesture;
      this.lastSide = side;
      this.gesture(gesture, side, between(1100, 2400), () => this.idle());
    });
  }

  private gesture(gesture: 'look' | 'turn' | 'up' | 'down' | 'tilt', side: number, hold: number, done: () => void): void {
    switch (gesture) {
      case 'look':
        return this.play('body', [[{ lookX: side }, 50], [{ lookX: 2 * side }, hold], [{ lookX: side }, 50], [{ lookX: 0 }, 0]], done);
      case 'up':
        if (Math.random() < 0.5) this.sway(side, 500);
        return this.play('body', [[{ lookY: -1 }, 50], [{ lookY: -2 }, hold], [{ lookY: -1 }, 50], [{ lookY: 0 }, 0]], done);
      case 'down':
        return this.play('body', [[{ lookY: 1 }, 90], [{ faceY: 1 }, hold], [{ faceY: 0 }, 70], [{ lookY: 0 }, 0]], done);
      case 'tilt':
        this.sway(side, 60);
        return this.play('body', [[{ tilt: side }, hold + 500], [{ tilt: 0 }, 0]], () => {
          this.sway(-side, 40);
          done();
        });
      case 'turn':
        // The eyes move first, then the head.
        if (Math.random() < 0.4) this.blink();
        this.play('body', [[{ lookX: side }, 50], [{ lookX: 2 * side }, 190], [{ turn: side, lookX: side }, 90],
          [{ turn: 2 * side, lookX: side }, hold + 500]], () => {
          this.sway(-side, 240);
          this.play('body', [[{ lookX: 0 }, 60], [{ lookX: -side }, 170], [{ turn: side, lookX: -side }, 90],
            [{ turn: 0, lookX: 0 }, 0]], done);
        });
        return this.sway(side, 250);
    }
  }

  private listen(): void {
    this.after('body', between(2600, 4800), () => {
      const chance = Math.random();
      const again = () => this.listen();
      const nod: Frame[] = [[{ sink: 1 }, 170], [{ sink: 0 }, 170]];
      if (chance < 0.6) return this.play('body', chance < 0.3 ? nod : [...nod, ...nod], again);
      if (chance < 0.82) {
        return this.play('body', [[{ lookY: 0 }, 80], [{ faceY: 0 }, between(900, 1500)], [{ lookY: 1 }, 80], [{ faceY: 1 }, 0]], again);
      }
      const tilt = -this.pose().tilt || 1;
      this.sway(tilt, 130);
      this.play('body', [[{ tilt: 0 }, 110], [{ tilt }, 0]], again);
    });
  }

  private think(): void {
    const light = (dots: number) => {
      this.set({ dots });
      this.after('dots', dots === 3 ? 1000 : 430, () => light((dots + 1) % 4));
    };
    const wander = () => this.after('body', between(2200, 3800), () => {
      const chance = Math.random();
      if (chance < 0.4) {
        return this.play('body', [[{ lookX: 0 }, 60], [{ lookX: -1 }, between(900, 1500)], [{ lookX: 0 }, 60], [{ lookX: 1 }, 0]], wander);
      }
      if (chance < 0.65) {
        this.sway(-1, 120);
        return this.play('body', [[{ lookY: -1 }, between(1100, 1700)], [{ lookY: -2 }, 0]], wander);
      }
      this.play('sprout', [[{ sprout: 0 }, 110], [{ sprout: -1 }, 110], [{ sprout: 1 }, 110], [{ sprout: -1 }, 110], [{ sprout: 0 }, 110],
        [{ sprout: 1 }, 0]]);
      wander();
    });
    light(1);
    wander();
  }

  // Pistou reads line by line through the magnifier.
  private search(): void {
    const quiver = () => this.play('sprout', [[{ sprout: 1 }, 80], [{ sprout: 0 }, 60], [{ sprout: -1 }, 80], [{ sprout: 0 }, 60],
      [{ sprout: 1 }, 80], [{ sprout: 0 }, 60], [{ sprout: -1 }, 80], [{ sprout: 0 }, between(180, 380)]], quiver);
    const move = (from: number, to: number, speed: number): Frame[] => {
      const step = Math.sign(to - from);
      const frames: Frame[] = [[{ lensLook: step }, speed + 20]];
      for (let x = from + step; x !== to + step; x += step) frames.push([{ lensX: x, turn: x - step }, speed]);
      return [...frames, [{ turn: to, lensLook: 0 }, between(240, 420)]];
    };
    const read = (second: boolean) => {
      const surprise: Frame[] = second && Math.random() < 0.5
        ? [[{ lensLarge: true, sink: -1 }, 420], [{ lensLarge: false, sink: 0 }, 120]] : [];
      const line = second ? 0 : 1;
      this.play('body', [...move(-2, 0, 50), ...move(0, 2, 50), ...surprise, [{ lensY: line, lookY: line }, 50], ...move(2, -2, 36)],
        () => read(!second));
    };
    quiver();
    this.play('body', move(0, -2, 50), () => read(false));
  }

  private talk(): void {
    const frames: Frame[] = [];
    const words = Math.floor(between(2, 5));
    const stressed = Math.floor(between(0, words));
    const side = pick([-1, 0, 0, 1]);
    let mouth: Pose['mouth'] = 'none';
    for (let word = 0; word < words; word++) {
      const syllables = pick([1, 2, 2, 3]);
      for (let syllable = 0; syllable < syllables; syllable++) {
        const strong = word === stressed && syllable === syllables - 1 && frames.length > 3;
        const head: Partial<Pose> = {};
        if (!frames.length) Object.assign(head, { sink: -1 }, this.pose().turn * side < 0 ? { turn: 0, lookX: 0 } : {});
        else if (frames.length < 4) Object.assign(head, { sink: 0, turn: side, lookX: -side });
        if (strong) head.sink = 1;
        frames.push([{ mouth: 'small', voice: 2, ...head }, strong ? 110 : between(45, 65)]);
        const shapes: Pose['mouth'][] = ['a', 'a', 'o', 'round', 'wide'];
        mouth = strong ? 'big' : pick(shapes.filter(shape => shape !== mouth));
        if (strong) frames.push([{ mouth, sink: 0, voice: 3 }, between(190, 250)], [{ mouth: 'wide', voice: 2 }, 70]);
        else frames.push([{ mouth }, between(100, 170)]);
      }
      frames.push([{ mouth: 'small' }, between(50, 110)]);
    }
    this.play('body', [...frames, [{ mouth: 'smile', voice: 1, sink: 0, turn: side, lookX: -side }, 90]], () => {
      if (!this.timers.has('lid') || Math.random() < 0.45) this.blink();
      this.after('body', between(300, 700), () => this.talk());
    });
  }

  private celebrate(): void {
    this.play('sprout', [[{ sprout: 0 }, 110], [{ sprout: 2 }, 190], [{ sprout: 0 }, 90], [{ sprout: 3 }, 130], [{ sprout: 2 }, 120],
      [{ sprout: 0 }, 0]]);
    this.after('scarf', 110, () => this.play('scarf', [[{ scarf: 2 }, 230], [{ scarf: 1 }, 60], [{ scarf: 0 }, 260], [{ scarf: 1 }, 0]]));
    this.play('body', [[{ sink: 1 }, 130], [{ sink: 0, jump: -2 }, 70], [{ jump: -3 }, 170], [{ jump: -2 }, 60], [{ jump: 0, sink: 1 }, 110],
      [{ sink: 0 }, 0]]);
  }

  // At rest, the eyes follow a nearby pointer one pixel at a time.
  private follow(event: PointerEvent): void {
    if (this.current !== 'idle' || this.timers.has('mood') || this.reducedMotion.matches) return;
    const box = this.element.getBoundingClientRect();
    const x = (event.clientX - box.left) / box.width - 0.5;
    const y = (event.clientY - box.top) / box.height - 0.55;
    if (Math.hypot(x, y) > 1.7) {
      if (this.following) this.release();
      return;
    }
    if (!this.following) {
      const { turn, tilt, faceY } = this.pose();
      if (turn || tilt || faceY) return;
      this.stop('body');
    }
    const aim = (value: number, previous: number) => this.following && Math.abs(value - previous) < 0.65
      ? previous : Math.max(-2, Math.min(2, Math.round(value)));
    this.target = { x: aim(x / 0.4, this.target.x), y: aim(y / 0.4, this.target.y) };
    this.following = true;
    this.after('release', 2200, () => this.release());
    if (!this.timers.has('gaze')) this.gaze();
  }

  private gaze(): void {
    const { lookX, lookY, faceY } = this.pose();
    const height = lookY + faceY;
    const x = lookX + Math.sign(this.target.x - lookX);
    const y = height + Math.sign(this.target.y - height);
    if (x === lookX && y === height) {
      if (!this.following) this.idle();
      return;
    }
    this.set({ lookX: x, lookY: Math.min(y, 1), faceY: y === 2 ? 1 : 0 });
    this.after('gaze', 55, () => this.gaze());
  }

  private release(): void {
    this.stop('release');
    this.following = false;
    this.target = { x: 0, y: 0 };
    if (!this.timers.has('gaze')) this.gaze();
  }
}
