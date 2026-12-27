import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { detectMobilePlatform } from '@/lib/device';
import { PwaInstallProvider } from '@/hooks/usePwaInstall';
import { PwaInstallBanner, PwaInstallGuide } from '@/components/pwa/PwaInstallGuide';

beforeEach(() => {
  localStorage.clear();
});

describe('detectMobilePlatform', () => {
  it('identifies iOS devices including iPhone, iPad, and touch-enabled iPadOS Safari', () => {
    expect(
      detectMobilePlatform(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1'
      )
    ).toBe('ios');
    expect(
      detectMobilePlatform(
        'Mozilla/5.0 (iPad; CPU OS 16_6 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1'
      )
    ).toBe('ios');
    expect(
      detectMobilePlatform(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15',
        5
      )
    ).toBe('ios');
  });

  it('identifies Android devices', () => {
    expect(
      detectMobilePlatform(
        'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/125.0 Mobile Safari/537.36'
      )
    ).toBe('android');
  });

  it('returns other for desktop browsers', () => {
    expect(
      detectMobilePlatform(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/125.0 Safari/537.36',
        0
      )
    ).toBe('other');
  });
});

describe('PwaInstallGuide & PwaInstallBanner', () => {
  it('renders animated iOS steps and switches cleanly to Android steps', async () => {
    const user = userEvent.setup();
    render(
      <PwaInstallProvider>
        <PwaInstallGuide initialPlatform="ios" />
      </PwaInstallProvider>
    );

    // Starts on iOS step 1
    expect(screen.getByRole('tab', { name: 'iOS (Safari)' })).toHaveAttribute(
      'aria-selected',
      'true'
    );
    expect(screen.getByLabelText('iOS Safari step 1 visual animation')).toBeInTheDocument();
    expect(screen.getByText('Tap the Share button')).toBeInTheDocument();

    // Advance to iOS step 2
    await user.click(screen.getByRole('button', { name: 'Next step' }));
    expect(screen.getByLabelText('iOS Safari step 2 visual animation')).toBeInTheDocument();
    expect(screen.getByText('Select "Add to Home Screen"')).toBeInTheDocument();

    // Switch to Android Chrome tab
    await user.click(screen.getByRole('tab', { name: 'Android (Chrome)' }));
    expect(screen.getByRole('tab', { name: 'Android (Chrome)' })).toHaveAttribute(
      'aria-selected',
      'true'
    );
    expect(screen.getByLabelText('Android Chrome step 1 visual animation')).toBeInTheDocument();
    expect(screen.getByText('Tap the browser menu (⋮)')).toBeInTheDocument();

    // Jump directly to Android step 3 by clicking step card
    await user.click(screen.getByRole('button', { name: /Confirm "Install"/i }));
    expect(screen.getByLabelText('Android Chrome step 3 visual animation')).toBeInTheDocument();
    expect(screen.getByText('Install SpotMe?')).toBeInTheDocument();
  });

  it('opens the install guide from PwaInstallBanner and persists dismissal', async () => {
    const user = userEvent.setup();
    const onOpenGuide = vi.fn();

    render(
      <PwaInstallProvider>
        <PwaInstallBanner onOpenGuide={onOpenGuide} />
      </PwaInstallProvider>
    );

    await user.click(screen.getByRole('button', { name: 'Install' }));
    expect(onOpenGuide).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'Dismiss install banner' }));
    expect(screen.queryByRole('region', { name: 'Install SpotMe app' })).not.toBeInTheDocument();
    expect(localStorage.getItem('spotme_pwa_install_banner_dismissed')).toBe('1');
  });
});
