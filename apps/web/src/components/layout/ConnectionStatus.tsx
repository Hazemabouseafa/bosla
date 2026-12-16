'use client';

import { useEffect } from 'react';
import { toast } from 'sonner';
import { useI18n } from '@/i18n/I18nProvider';

export function ConnectionStatus() {
  const { isEn } = useI18n();
  useEffect(() => {
    if (process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator && window.isSecureContext) {
      void navigator.serviceWorker.register('/bosla-sw.js').catch(() => {
        // Navigation remains available when the browser blocks service workers.
      });
    }
    const offline = () => toast.warning(isEn ? 'You are offline' : 'الاتصال بالإنترنت انقطع', { id: 'connection', duration: Infinity });
    const online = () => toast.success(isEn ? 'Back online' : 'الاتصال رجع', { id: 'connection', duration: 3000 });
    if (!navigator.onLine) offline();
    window.addEventListener('offline', offline);
    window.addEventListener('online', online);
    return () => {
      window.removeEventListener('offline', offline);
      window.removeEventListener('online', online);
    };
  }, [isEn]);
  return null;
}
