'use client';

import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';

export function PublicModeToggle({ isEn }: { isEn: boolean }) {
  const [isLight, setIsLight] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const sync = () => setIsLight(document.documentElement.dataset.boslaPublicMode === 'light');
    const onStorage = (event: StorageEvent) => {
      if (event.key !== 'bosla_public_mode') return;
      document.documentElement.dataset.boslaPublicMode = event.newValue === 'light' ? 'light' : 'dark';
      sync();
    };
    sync();
    setReady(true);
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  function toggle() {
    const next = isLight ? 'dark' : 'light';
    document.documentElement.dataset.boslaPublicMode = next;
    setIsLight(next === 'light');
    try { localStorage.setItem('bosla_public_mode', next); } catch { /* Keep the choice for this page. */ }
  }

  const label = isLight ? (isEn ? 'Dark mode' : 'الوضع الليلي') : (isEn ? 'Light mode' : 'الوضع النهاري');
  return (
    <button type="button" disabled={!ready} onClick={toggle} title={label} aria-label={label} data-testid="public-mode-toggle"
      className="grid size-9 shrink-0 place-items-center rounded-lg border border-bosla-line bg-bosla-surface text-bosla-ink transition-colors hover:border-bosla-borderActive cursor-pointer">
      {isLight ? <Moon size={17} aria-hidden="true" /> : <Sun size={17} aria-hidden="true" />}
    </button>
  );
}
