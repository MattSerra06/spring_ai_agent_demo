// A drawing is a map from "x,y" to a palette letter. Dots are transparent.
export type Grid = Map<string, string>;
export type Layer = { fill: string; path: string };
type Move = (x: number, y: number) => [number, number];

export function stamp(grid: Grid, rows: string[], x = 0, y = 0, move: Move = (x, y) => [x, y]): Grid {
  rows.forEach((row, j) => [...row].forEach((letter, i) => {
    if (letter !== '.') grid.set(move(x + i, y + j).join(), letter);
  }));
  return grid;
}

export function position(cell: string): [number, number] {
  const [x, y] = cell.split(',').map(Number);
  return [x, y];
}

// Merges horizontal neighbours so that each run becomes one rectangle.
export function pixelPath(cells: string[]): string {
  const sorted = cells.map(position).sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  let path = '';
  for (let i = 0; i < sorted.length;) {
    const [x, y] = sorted[i];
    let width = 1;
    while (sorted[i + width]?.[1] === y && sorted[i + width][0] === x + width) width++;
    path += `M${x} ${y}h${width}v1h-${width}z`;
    i += width;
  }
  return path;
}

export function layers(grid: Grid, palette: Record<string, string>): Layer[] {
  return Object.entries(palette).flatMap(([letter, fill]) => {
    const cells = [...grid.keys()].filter(cell => grid.get(cell) === letter);
    return cells.length ? [{ fill, path: pixelPath(cells) }] : [];
  });
}
