import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { getMobilePlatform, isStandalonePwa, type MobilePlatform } from '@/lib/device';

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  prompt: () => Promise<void>;
}

interface PwaInstallContextValue {
  platform: MobilePlatform;
  isInstalled: boolean;
  canNativePrompt: boolean;
  bannerDismissed: boolean;
  promptNativeInstall: () => Promise<'accepted' | 'dismissed' | 'unavailable'>;
  dismissBanner: () => void;
}

const DISMISS_STORAGE_KEY = 'spotme_pwa_install_banner_dismissed';

const PwaInstallContext = createContext<PwaInstallContextValue>({
  platform: 'other',
  isInstalled: false,
  canNativePrompt: false,
  bannerDismissed: false,
  promptNativeInstall: async () => 'unavailable',
  dismissBanner: () => {},
});

export function PwaInstallProvider({ children }: { children: ReactNode }) {
  const [platform] = useState<MobilePlatform>(() => getMobilePlatform());
  const [isInstalled, setIsInstalled] = useState<boolean>(() => isStandalonePwa());
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [bannerDismissed, setBannerDismissed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(DISMISS_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const promptNativeInstall = useCallback(async () => {
    if (!deferredPrompt) return 'unavailable' as const;
    try {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setIsInstalled(true);
        setDeferredPrompt(null);
      }
      return outcome;
    } catch {
      return 'dismissed' as const;
    }
  }, [deferredPrompt]);

  const dismissBanner = useCallback(() => {
    setBannerDismissed(true);
    try {
      localStorage.setItem(DISMISS_STORAGE_KEY, '1');
    } catch {
      // ignore storage errors
    }
  }, []);

  return (
    <PwaInstallContext.Provider
      value={{
        platform,
        isInstalled,
        canNativePrompt: Boolean(deferredPrompt),
        bannerDismissed,
        promptNativeInstall,
        dismissBanner,
      }}
    >
      {children}
    </PwaInstallContext.Provider>
  );
}

export function usePwaInstall() {
  return useContext(PwaInstallContext);
}
