import type { KeyboardEvent } from 'react';

/** Rải vào thẻ không phải nút nhưng bấm được (`onClick`): Tab tới được, Enter và phím cách làm như bấm chuột. */
export const PHIM_BAM = {
  role: 'button',
  tabIndex: 0,
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
    if (event.target !== event.currentTarget || (event.key !== 'Enter' && event.key !== ' ')) return;
    event.preventDefault();
    event.currentTarget.click();
  },
} as const;
