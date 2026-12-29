import type { IconName } from './icon';

export interface Topic {
  name: string;
  question: string;
  icon: IconName;
  color: 'yellow' | 'orange' | 'contrast' | 'green';
}

export const topics: Topic[] = [
  { name: 'Petrol', question: 'How much is petrol in France today?', icon: 'pump', color: 'yellow' },
  { name: 'Flu', question: 'How bad is the flu right now?', icon: 'thermometer', color: 'orange' },
  { name: 'Snow', question: 'Is there enough snow to ski?', icon: 'snowflake', color: 'contrast' },
  { name: 'House', question: 'What’s a house on my street worth?', icon: 'house', color: 'green' }
];
