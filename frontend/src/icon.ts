import { Component, computed, input } from '@angular/core';
import { layers, stamp } from './pixels';

const icons = {
  panel: ['#########', '#..#....#', '#..#....#', '#..#....#', '#..#....#', '#..#....#', '#########'],
  plus: ['...#...', '...#...', '...#...', '#######', '...#...', '...#...', '...#...'],
  trash: ['..###..', '#######', '.......', '.#####.', '.#.#.#.', '.#.#.#.', '.#.#.#.', '.#####.'],
  expand: ['#.....#', '##...##', '.##.##.', '..###..', '...#...'],
  latest: ['...#...', '...#...', '...#...', '#..#..#', '.#####.', '..###..', '...#...'],
  heart: ['.##.##.', '#E#####', '#######', '.#####.', '..###..', '...#...'],
  close: ['##...##', '###.###', '.#####.', '..###..', '.#####.', '###.###', '##...##'],
  check: ['.......##', '......###', '.....###.', '##..###..', '######...', '.####....', '..##.....'],
  sun: ['...#...', '.#...#.', '..###..', '#.###.#', '..###..', '.#...#.', '...#...'],
  moon: ['..###..', '.##....', '##.....', '##.....', '##....#', '.##..##', '..####.'],
  sprout: ['.GGG...DDD', 'GGGG..DDDD', 'GGGGGGDDD.', '.GGGGGDD..', '....GG....', '....GG....'],
  pump: ['#######.....', '#EEEEE#.#...', '#EEEEE#.##..', '#EEEEE#..#..', '########.#..', '########.#..', '###R###.##..',
    '##RRR##.#...', '##RRR####...', '#######.....', '#######.....', '#######.....'],
  thermometer: ['..####......', '.#EEEE#.....', '.#EEEE###...', '.#ECCE#.....', '.#ECCE##....', '.#ECCE#.....', '.#ECCE###...',
    '.#ECCE#.....', '#ECCCCE#....', '#CCCCCC#....', '#ECCCCE#....', '.######.....'],
  snowflake: ['.....#......', '..#.###.#...', '.##..#..##..', '...#.#.#....', '.#..###..#..', '###########.', '.#..###..#..',
    '...#.#.#....', '.##..#..##..', '..#.###.#...', '.....#......', '............'],
  house: ['........##..', '....##..##..', '...####.##..', '..########..', '.##########.', '############', '.#EE####EE#.',
    '.#EE####EE#.', '.####RR####.', '.####RR####.', '.####RR####.', '.####RR####.']
};
const palette = { '#': 'currentColor', E: '#FFF6E0', R: '#F9500F', C: '#DE1D0A', G: '#4F8A2B', D: '#86B53A' };

export type IconName = keyof typeof icons;

@Component({
  selector: 'app-icon',
  template: `
    <svg [attr.viewBox]="viewBox()" [attr.width]="columns() * scale()" [attr.height]="rows().length * scale()"
         shape-rendering="crispEdges" aria-hidden="true">
      @for (layer of layers(); track layer.fill) { <path [attr.fill]="layer.fill" [attr.d]="layer.path"/> }
    </svg>
  `
})
export class Icon {
  readonly name = input.required<IconName>();
  readonly scale = input(2);
  readonly rows = computed(() => icons[this.name()]);
  readonly columns = computed(() => this.rows()[0].length);
  readonly viewBox = computed(() => `0 0 ${this.columns()} ${this.rows().length}`);
  readonly layers = computed(() => layers(stamp(new Map(), this.rows()), palette));
}
