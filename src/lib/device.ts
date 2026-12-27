/**
 * Mobile phone user-agent detection.
 *
 * Intentionally returns `true` ONLY for handheld mobile phone user agents
 * (iPhone, iPod, Android phones, Windows Phone, etc.) and returns `false` for
 * desktop browsers AND tablets (iPad, iPadOS desktop-class Safari, Android
 * tablets without "Mobile", Kindle/Silk, etc.) so desktop and tablet devices
 * preserve the standard desktop/tablet design.
 */

interface NavigatorWithUAData extends Navigator {
  userAgentData?: {
    mobile?: boolean;
  };
}

const TABLET_UA_PATTERN =
  /\b(iPad|Tablet|PlayBook|Silk|Kindle|TouchPad|Nexus\s(?:7|9|10)|SM-T\d+|KF[A-Z]{2,4})\b/i;

const MOBILE_PHONE_UA_PATTERN =
  /\b(iPhone|iPod|Windows Phone|IEMobile|WPDesktop|Opera Mini|Opera Mobi|BlackBerry|BB10|webOS|Mobile Safari|Fennec|Maemo|Symbian|KaiOS)\b/i;

const DESKTOP_OS_UA_PATTERN = /\b(Macintosh|Windows NT|X11|CrOS)\b/i;

export function detectMobileUserAgent(
  userAgent: string,
  userAgentDataMobile?: boolean
): boolean {
  const ua = (userAgent || '').trim();

  // 1. Explicitly exclude tablets (iPad, Kindle/Silk, Android tablets, etc.)
  if (TABLET_UA_PATTERN.test(ua)) {
    return false;
  }

  // Standard Android tablets include "Android" without "Mobile"
  if (/\bAndroid\b/i.test(ua)) {
    return /\bMobile\b/i.test(ua);
  }

  // 2. Match known mobile phone user agents (iPhone, iPod, Windows Phone, etc.)
  if (MOBILE_PHONE_UA_PATTERN.test(ua)) {
    return true;
  }

  // 3. Generic "Mobile" token when not an explicit desktop OS
  if (/\bMobile\b/i.test(ua) && !DESKTOP_OS_UA_PATTERN.test(ua)) {
    return true;
  }

  // 4. Fallback to Chromium User-Agent Client Hints if UA is reduced/ambiguous
  if (userAgentDataMobile === true && !DESKTOP_OS_UA_PATTERN.test(ua)) {
    return true;
  }

  return false;
}

export type MobilePlatform = 'ios' | 'android' | 'other';

export function detectMobilePlatform(
  userAgent: string,
  maxTouchPoints = 0
): MobilePlatform {
  const ua = (userAgent || '').trim();
  if (/\b(iPhone|iPad|iPod)\b/i.test(ua)) {
    return 'ios';
  }
  // iPadOS 13+ desktop-class Safari reports Macintosh with multi-touch support
  if (/\bMacintosh\b/i.test(ua) && maxTouchPoints > 1) {
    return 'ios';
  }
  if (/\bAndroid\b/i.test(ua)) {
    return 'android';
  }
  return 'other';
}

export function isMobileUserAgent(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as NavigatorWithUAData;
  return detectMobileUserAgent(nav.userAgent ?? '', nav.userAgentData?.mobile);
}

export function getMobilePlatform(): MobilePlatform {
  if (typeof navigator === 'undefined') return 'other';
  return detectMobilePlatform(navigator.userAgent ?? '', navigator.maxTouchPoints ?? 0);
}

export function isStandalonePwa(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  if (nav.standalone === true) return true;
  if (typeof window.matchMedia === 'function') {
    return window.matchMedia('(display-mode: standalone)').matches;
  }
  return false;
}
