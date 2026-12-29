import type { IconName } from './icon';

export interface Topic {
  name: string;
  question: string;
  icon: IconName;
  color: 'yellow' | 'orange' | 'contrast' | 'green';
}

export const topics: Topic[] = [
  { name: 'Petrol', question: 'Why does petrol cost more on the motorway?', icon: 'pump', color: 'yellow' },
  { name: 'Flu', question: 'How do I tell a cold from the flu?', icon: 'thermometer', color: 'orange' },
  { name: 'Snow', question: 'Why is snow white?', icon: 'snowflake', color: 'contrast' },
  { name: 'House', question: 'What should I check before buying a house?', icon: 'house', color: 'green' }
];
