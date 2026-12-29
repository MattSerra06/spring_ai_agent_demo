import type { IconName } from './icon';

export interface Topic {
  question: string;
  icon: IconName;
  color: 'yellow' | 'orange' | 'contrast' | 'green';
}

export const topics: Topic[] = [
  { question: 'Why does petrol cost more on the motorway?', icon: 'pump', color: 'yellow' },
  { question: 'How do I tell a cold from the flu?', icon: 'thermometer', color: 'orange' },
  { question: 'Why is snow white?', icon: 'snowflake', color: 'contrast' },
  { question: 'What should I check before buying a house?', icon: 'house', color: 'green' }
];
