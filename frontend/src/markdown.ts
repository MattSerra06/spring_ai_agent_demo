import { Pipe, PipeTransform } from '@angular/core';
import { Marked } from 'marked';

const parser = new Marked({
  renderer: {
    html: ({ text }) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;'),
    image: ({ text }) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  }
});

// Keep Angular's [innerHTML] sanitizer enabled for generated links and markup.
@Pipe({ name: 'markdown' })
export class Markdown implements PipeTransform {
  transform(text: string) {
    return parser.parse(text, { async: false });
  }
}
