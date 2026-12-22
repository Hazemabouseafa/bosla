'use client';

import { CircleAlert, CircleCheck, Info } from 'lucide-react';
import { Toaster } from 'sonner';
import { useI18n } from '@/i18n/I18nProvider';

export function AppToaster() {
  const { isEn, isRtl } = useI18n();

  return (
    <div className="bosla-toast-viewport">
      <Toaster
        dir={isRtl ? 'rtl' : 'ltr'}
        position={isRtl ? 'bottom-right' : 'bottom-left'}
        containerAriaLabel={isEn ? 'Notifications' : 'الإشعارات'}
        duration={4500}
        visibleToasts={3}
        icons={{
          success: <CircleCheck className="text-emerald-600 dark:text-emerald-400" aria-hidden="true" size={18} />,
          error: <CircleAlert aria-hidden="true" size={18} />,
          info: <Info aria-hidden="true" size={18} />,
        }}
        toastOptions={{ unstyled: true, className: 'bosla-toast' }}
      />
    </div>
  );
}
