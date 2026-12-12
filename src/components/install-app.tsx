'use client';

import Link from 'next/link';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Download } from 'lucide-react';

interface InstallPromptEvent extends Event {
  prompt(): Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

type InstallState = { canPrompt: boolean; installed: boolean; install: () => Promise<void> };
const InstallContext = createContext<InstallState>({ canPrompt: false, installed: false, install: async () => {} });
type InstallNavigator = Navigator & { install?: () => Promise<unknown> };

export function InstallAppProvider({ children }: { children: ReactNode }) {
  const [prompt, setPrompt] = useState<InstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [hasInstallApi, setHasInstallApi] = useState(false);

  useEffect(() => {
    const display = matchMedia('(display-mode: standalone)');
    const ready = (event: Event) => {
      event.preventDefault();
      setPrompt(event as InstallPromptEvent);
    };
    const launched = () => setInstalled(display.matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone));
    const done = () => { setPrompt(null); setInstalled(true); };
    const frame = requestAnimationFrame(() => {
      launched();
      setHasInstallApi(typeof (navigator as InstallNavigator).install === 'function');
    });
    window.addEventListener('beforeinstallprompt', ready);
    window.addEventListener('appinstalled', done);
    display.addEventListener('change', launched);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('beforeinstallprompt', ready);
      window.removeEventListener('appinstalled', done);
      display.removeEventListener('change', launched);
    };
  }, []);

  async function install() {
    try {
      if (prompt) {
        setPrompt(null);
        if ((await prompt.prompt()).outcome === 'accepted') setInstalled(true);
      } else {
        await (navigator as InstallNavigator).install?.();
      }
    } catch {
      // Cancellation and unavailable OS integration leave browser installation available.
    }
  }
  return <InstallContext.Provider value={{ canPrompt: Boolean(prompt) || hasInstallApi, installed, install }}>
    {children}
  </InstallContext.Provider>;
}

export function InstallApp({ instructions = false }: { instructions?: boolean }) {
  const { canPrompt, installed, install } = useContext(InstallContext);
  if (installed) return instructions ? <p>Cocotte is installed on this device.</p> : null;
  if (!instructions && !canPrompt) return <Link className="install-app-link" href="/settings#install-heading"><Download size={16}/>Download Cocotte App</Link>;
  return <>
    {canPrompt && <button className={instructions ? 'btn' : 'install-app-link'} onClick={() => void install()}>
      <Download size={16}/>Download Cocotte App
    </button>}
    {instructions && <ul className="list-disc space-y-2 pl-5 text-sm">
      <li><strong>iPhone or iPad</strong> · In Safari, choose Share → Add to Home Screen.</li>
      <li><strong>Android</strong> · Choose Install app or Add to Home screen from the browser menu.</li>
      <li><strong>Desktop</strong> · Use the address-bar install icon or the browser’s install menu.</li>
    </ul>}
  </>;
}
