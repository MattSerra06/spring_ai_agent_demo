import type { IconName } from './icon';

export interface Topic {
  question: string;
  icon: IconName;
  color: 'yellow' | 'orange' | 'contrast' | 'green';
}

export const topics: Topic[] = [
  { question: 'How much is petrol in France today?', icon: 'pump', color: 'yellow' },
  { question: 'How bad is the flu in France right now?', icon: 'thermometer', color: 'orange' },
  { question: 'What’s in the news in France today?', icon: 'newspaper', color: 'contrast' },
  { question: 'What do houses sell for in Nantes?', icon: 'house', color: 'green' }
];
