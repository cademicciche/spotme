import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { BrandLogo } from '@/components/BrandLogo';
import { enqueueSetUpdate, loadOfflineQueue } from '@/lib/offlineQueue';

describe('BrandLogo', () => {
  it('renders official icon asset with accessible alt text', () => {
    render(<BrandLogo variant="icon" />);
    const img = screen.getByAltText('SpotMe icon');
    expect(img).toHaveAttribute('src', '/branding/splash-logo.webp');
  });

  it('renders official wordmark inside light container for dark-surface contrast', () => {
    render(<BrandLogo variant="wordmark" onDarkSurface />);
    const img = screen.getByAltText('SpotMe');
    expect(img).toHaveAttribute('src', '/branding/splash-wordmark.webp');
    expect(img.parentElement?.className).toContain('bg-white');
  });
});

describe('offline workout sync queue', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('coalesces repeated offline edits for the same set without losing fields', () => {
    enqueueSetUpdate({
      id: 'set-1',
      sessionId: 'sess-1',
      patch: { actual_weight_kg: 80 },
    });
    enqueueSetUpdate({
      id: 'set-1',
      sessionId: 'sess-1',
      patch: { actual_reps: 10, is_completed: true },
    });

    const queue = loadOfflineQueue();
    expect(queue).toHaveLength(1);
    expect(queue[0].patch).toEqual({
      actual_weight_kg: 80,
      actual_reps: 10,
      is_completed: true,
    });
  });
});
