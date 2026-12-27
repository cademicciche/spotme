import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useState,
  type ReactNode,
} from 'react';
import { isMobileUserAgent } from '@/lib/device';

interface DeviceModeContextValue {
  /** True only when the user agent is a mobile phone (false on desktop and tablet). */
  isMobile: boolean;
}

const DeviceModeContext = createContext<DeviceModeContextValue>({ isMobile: false });

const useIsomorphicLayoutEffect =
  typeof window !== 'undefined' ? useLayoutEffect : useEffect;

export function DeviceModeProvider({
  children,
  forceMobile,
}: {
  children: ReactNode;
  forceMobile?: boolean;
}) {
  const [detectedMobile, setDetectedMobile] = useState<boolean>(() => isMobileUserAgent());
  const isMobile = forceMobile ?? detectedMobile;

  useIsomorphicLayoutEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.dataset.device = isMobile ? 'mobile' : 'desktop';
  }, [isMobile]);

  // Re-check user agent on viewport/orientation changes (helpful when toggling DevTools device emulation;
  // desktop window resizes do not alter navigator.userAgent so desktop stays desktop).
  useEffect(() => {
    if (forceMobile !== undefined || typeof window === 'undefined') return;
    const sync = () => {
      const next = isMobileUserAgent();
      setDetectedMobile((prev) => (prev === next ? prev : next));
    };
    window.addEventListener('resize', sync);
    window.addEventListener('orientationchange', sync);
    return () => {
      window.removeEventListener('resize', sync);
      window.removeEventListener('orientationchange', sync);
    };
  }, [forceMobile]);

  return (
    <DeviceModeContext.Provider value={{ isMobile }}>
      {children}
    </DeviceModeContext.Provider>
  );
}

export function useDeviceMode() {
  return useContext(DeviceModeContext);
}
