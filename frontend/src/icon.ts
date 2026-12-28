import { Component, input } from '@angular/core';

const paths = {
  panel: 'M5 4h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V6q0-2 2-2ZM9 4v16',
  plus: 'M12 5v14M5 12h14',
  trash: 'M3 6h18M9 6V3h6v3M5 6l1 14q0 1 1 1h10q1 0 1-1l1-14M10 10v7m4-7v7',
  arrow: 'M12 20V4m-7 7 7-7 7 7',
  down: 'M6 9l6 6 6-6',
  close: 'M6 6l12 12M6 18 18 6',
  stop: 'M6 6h12v12H6z',
  tool: 'M14 6.5l3.8-3.8a6.4 6.4 0 0 0-8.1 8.1l-7 7a2.5 2.5 0 0 0 3.5 3.5l7-7a6.4 6.4 0 0 0 8.1-8.1L17.5 10H14z',
  bulb: 'M9 16c0-3-4-3.5-4-7a7 7 0 0 1 14 0c0 3.5-4 4-4 7H9Zm0 3h6m-5 3h4',
  history: 'M3 10a9 9 0 1 1 1 7M3 5v5h5m4-3v6l3 2'
};

@Component({
  selector: 'app-icon',
  template: `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
         stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path [attr.d]="paths[name()]" [attr.fill]="name() === 'stop' ? 'currentColor' : null"/>
    </svg>
  `
})
export class Icon {
  readonly name = input.required<keyof typeof paths>();
  readonly paths = paths;
}
