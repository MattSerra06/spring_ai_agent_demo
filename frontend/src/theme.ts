import { computed, signal } from '@angular/core';

// index.html applies the saved theme before the first paint.
const key = 'theme';
const system = matchMedia('(prefers-color-scheme: dark)');
const systemDark = signal(system.matches);
const saved = signal(localStorage.getItem(key));
system.addEventListener('change', () => systemDark.set(system.matches));

export const dark = computed(() => saved() ? saved() === 'dark' : systemDark());

// Going back to the system theme clears the choice, so the app follows the system again.
export function toggleTheme(): void {
  const choice = dark() === systemDark() ? (dark() ? 'light' : 'dark') : null;
  if (choice) localStorage.setItem(key, choice);
  else localStorage.removeItem(key);
  document.documentElement.style.colorScheme = choice ?? '';
  saved.set(choice);
}
