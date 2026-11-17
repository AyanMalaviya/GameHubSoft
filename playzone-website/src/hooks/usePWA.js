/**
 * usePWA — centralised PWA hook
 *
 * SW registration and caching are handled entirely by vite-plugin-pwa (autoUpdate).
 * Updates happen silently and seamlessly in the background without interrupting the user.
 *
 * This hook ONLY manages:
 *   - beforeinstallprompt  → install banner
 *   - appinstalled         → hide banner
 *   - display-mode media   → detect standalone
 */
import { useState, useEffect, useRef } from 'react';

export default function usePWA() {
  const [isInstallable, setIsInstallable] = useState(false);
  const [isInstalled,   setIsInstalled]   = useState(false);
  const deferredPrompt = useRef(null);

  useEffect(() => {
    // ── Detect standalone (already installed as PWA) ──────────────────────────
    const mq = window.matchMedia('(display-mode: standalone)');
    setIsInstalled(mq.matches || !!window.navigator.standalone);
    const onMQChange = e => setIsInstalled(e.matches);
    mq.addEventListener('change', onMQChange);

    // ── Capture install prompt ────────────────────────────────────────────────
    const onBIP = e => {
      e.preventDefault();
      deferredPrompt.current = e;
      setIsInstallable(true);
    };
    window.addEventListener('beforeinstallprompt', onBIP);

    // ── Hide banner after user installs ──────────────────────────────────────
    const onAppInstalled = () => {
      deferredPrompt.current = null;
      setIsInstallable(false);
      setIsInstalled(true);
    };
    window.addEventListener('appinstalled', onAppInstalled);

    return () => {
      mq.removeEventListener('change', onMQChange);
      window.removeEventListener('beforeinstallprompt', onBIP);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  // ── Install ───────────────────────────────────────────────────────────────
  const installApp = async () => {
    if (!deferredPrompt.current) return;
    deferredPrompt.current.prompt();
    const { outcome } = await deferredPrompt.current.userChoice;
    if (outcome === 'accepted') {
      deferredPrompt.current = null;
      setIsInstallable(false);
    }
  };

  return { isInstallable, isInstalled, installApp };
}
