import { useCallback, useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  prompt(): Promise<void>;
}

let capturedDeferredPrompt: BeforeInstallPromptEvent | null = null;
const subscribers = new Set<() => void>();

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    capturedDeferredPrompt = e as BeforeInstallPromptEvent;
    subscribers.forEach((fn) => fn());
  });

  window.addEventListener('appinstalled', () => {
    capturedDeferredPrompt = null;
    subscribers.forEach((fn) => fn());
  });
}

function checkIsStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const standaloneMedia = window.matchMedia?.('(display-mode: standalone)').matches;
  const iosStandalone = Boolean(
    (window.navigator as unknown as { standalone?: boolean }).standalone
  );
  return Boolean(standaloneMedia || iosStandalone);
}

export function usePwaInstall() {
  const [isStandalone, setIsStandalone] = useState<boolean>(() => checkIsStandalone());
  const [canInstallNative, setCanInstallNative] = useState<boolean>(() =>
    Boolean(capturedDeferredPrompt)
  );

  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const isAndroid = /Android/i.test(ua);
  const isIOS = /iPhone|iPad|iPod/i.test(ua);

  useEffect(() => {
    const sync = () => {
      setIsStandalone(checkIsStandalone());
      setCanInstallNative(Boolean(capturedDeferredPrompt));
    };
    subscribers.add(sync);

    const media = window.matchMedia?.('(display-mode: standalone)');
    media?.addEventListener?.('change', sync);

    return () => {
      subscribers.delete(sync);
      media?.removeEventListener?.('change', sync);
    };
  }, []);

  const triggerInstall = useCallback(async (): Promise<boolean> => {
    if (!capturedDeferredPrompt) return false;
    try {
      await capturedDeferredPrompt.prompt();
      const choice = await capturedDeferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        capturedDeferredPrompt = null;
        setCanInstallNative(false);
        return true;
      }
    } catch {
      // Ignorar si el usuario cerró el diálogo del sistema
    }
    return false;
  }, []);

  return {
    isStandalone,
    canInstallNative,
    isAndroid,
    isIOS,
    triggerInstall
  };
}
