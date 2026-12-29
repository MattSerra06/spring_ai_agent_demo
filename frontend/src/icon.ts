import { Component, computed, input } from '@angular/core';
import { layers, stamp } from './pixels';

const icons = {
  panel: ['#########', '#..#....#', '#..#....#', '#..#....#', '#..#....#', '#..#....#', '#########'],
  plus: ['...#...', '...#...', '...#...', '#######', '...#...', '...#...', '...#...'],
  trash: ['..###..', '#######', '.......', '.#####.', '.#.#.#.', '.#.#.#.', '.#.#.#.', '.#####.'],
  expand: ['#.....#', '##...##', '.##.##.', '..###..', '...#...'],
  latest: ['...#...', '...#...', '...#...', '#..#..#', '.#####.', '..###..', '...#...'],
  close: ['##...##', '###.###', '.#####.', '..###..', '.#####.', '###.###', '##...##'],
  check: ['.......##', '......###', '.....###.', '##..###..', '######...', '.####....', '..##.....'],
  history: ['.#####.', '#..#..#', '#..#..#', '#..##.#', '#.....#', '#.....#', '.#####.'],
  sprout: ['.GGG...DDD', 'GGGG..DDDD', 'GGGGGGDDD.', '.GGGGGDD..', '....GG....', '....GG....']
};
const palette = { '#': 'currentColor', G: '#4F8A2B', D: '#86B53A' };

export type IconName = keyof typeof icons;

@Component({
  selector: 'app-icon',
  template: `
    <svg [attr.viewBox]="viewBox()" [attr.width]="columns() * 2" [attr.height]="rows().length * 2"
         shape-rendering="crispEdges" aria-hidden="true">
      @for (layer of layers(); track layer.fill) { <path [attr.fill]="layer.fill" [attr.d]="layer.path"/> }
    </svg>
  `
})
export class Icon {
  readonly name = input.required<IconName>();
  readonly rows = computed(() => icons[this.name()]);
  readonly columns = computed(() => this.rows()[0].length);
  readonly viewBox = computed(() => `0 0 ${this.columns()} ${this.rows().length}`);
  readonly layers = computed(() => layers(stamp(new Map(), this.rows()), palette));
}
