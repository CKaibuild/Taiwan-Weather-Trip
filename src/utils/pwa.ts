export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{
    outcome: 'accepted' | 'dismissed';
    platform: string;
  }>;
  prompt(): Promise<void>;
}

export function isStandaloneDisplayMode(): boolean {
  if (typeof window === 'undefined') return false;
  const standaloneMedia = window.matchMedia?.('(display-mode: standalone)').matches;
  const iosStandalone = Boolean(
    (window.navigator as Navigator & { standalone?: boolean }).standalone
  );
  return Boolean(standaloneMedia || iosStandalone);
}

export interface InAppBrowserInfo {
  isInApp: boolean;
  appName: string | null;
}

/**
 * Detect common social app embedded webviews (LINE, Facebook, Instagram, WeChat)
 * where localStorage persistence and file downloads can be restricted.
 */
export function detectInAppBrowser(userAgent?: string): InAppBrowserInfo {
  const ua =
    typeof userAgent === 'string'
      ? userAgent
      : typeof navigator !== 'undefined'
        ? navigator.userAgent || ''
        : '';

  if (!ua) {
    return { isInApp: false, appName: null };
  }
  if (/\bLine\b/i.test(ua)) {
    return { isInApp: true, appName: 'LINE' };
  }
  if (/Instagram/i.test(ua)) {
    return { isInApp: true, appName: 'Instagram' };
  }
  if (/\bFBAN\b|\bFBAV\b|\bFB_IAB\b/i.test(ua)) {
    return { isInApp: true, appName: 'Facebook' };
  }
  if (/MicroMessenger/i.test(ua)) {
    return { isInApp: true, appName: 'WeChat' };
  }
  return { isInApp: false, appName: null };
}

export function isIosDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isClassicIos = /iPhone|iPad|iPod/i.test(ua);
  const isIpadOs =
    navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  return isClassicIos || isIpadOs;
}

export function registerServiceWorker(): void {
  if (!import.meta.env.PROD) return;
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

  const baseUrl = import.meta.env.BASE_URL;
  const normalizedBase =
    baseUrl && baseUrl !== '/' && baseUrl !== './'
      ? `${baseUrl.replace(/\/+$/, '')}/`
      : './';

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register(`${normalizedBase}sw.js`, { scope: normalizedBase })
      .catch(() => {
        // Ignore SW registration failures in restricted browser contexts
      });
  });
}
