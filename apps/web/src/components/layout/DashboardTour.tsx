'use client';

import { useEffect, useRef, useState } from 'react';
import { driver, type DriveStep, type Driver } from 'driver.js';
import 'driver.js/dist/driver.css';
import { CircleHelp } from 'lucide-react';

export type TourStep = {
  target?: string;
  selector?: string;
  title: string;
  detail: string;
  side?: 'top' | 'right' | 'bottom' | 'left';
  align?: 'start' | 'center' | 'end';
};

function isElementVisible(el: HTMLElement | null): el is HTMLElement {
  if (!el) return false;
  if (el.getClientRects().length === 0) return false;
  const style = window.getComputedStyle(el);
  return style.display !== 'none' && style.visibility !== 'hidden';
}

export function DashboardTour({
  steps,
  isEn,
  tourKey = 'default',
  onBeforeStart,
}: {
  steps: TourStep[];
  isEn: boolean;
  tourKey?: string;
  onBeforeStart?: () => void | Promise<void>;
}) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const driverRef = useRef<Driver | null>(null);
  const storageKey = `bosla_driver_tour_seen_${tourKey}`;
  const [hasSeen, setHasSeen] = useState(true);

  useEffect(() => {
    try {
      setHasSeen(localStorage.getItem(storageKey) === 'true');
    } catch {
      setHasSeen(false);
    }
  }, [storageKey]);

  useEffect(() => {
    return () => {
      driverRef.current?.destroy();
      driverRef.current = null;
    };
  }, [isEn]);

  const markSeen = () => {
    setHasSeen(true);
    try {
      localStorage.setItem(storageKey, 'true');
    } catch {
      // Ignore storage quota errors
    }
  };

  async function start() {
    driverRef.current?.destroy();

    if (onBeforeStart) {
      await onBeforeStart();
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      });
    }

    const driverSteps: DriveStep[] = [];
    for (const s of steps) {
      if (!s.target && !s.selector) {
        driverSteps.push({
          popover: {
            title: s.title,
            description: s.detail,
            align: 'center',
          },
        });
        continue;
      }

      const el = s.selector
        ? document.querySelector<HTMLElement>(s.selector)
        : document.querySelector<HTMLElement>(`[data-bosla-tour="${s.target}"]`);

      if (!isElementVisible(el)) continue;

      driverSteps.push({
        element: el,
        popover: {
          title: s.title,
          description: s.detail,
          side: s.side ?? 'bottom',
          align: s.align ?? 'center',
        },
      });
    }

    if (driverSteps.length === 0) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const instance = driver({
      animate: !prefersReducedMotion,
      duration: 160,
      overlayColor: '#050A24',
      overlayOpacity: 0.68,
      stagePadding: 8,
      stageRadius: 14,
      smoothScroll: false,
      scrollIntoView: { block: 'center', inline: 'nearest' },
      allowClose: true,
      allowKeyboardControl: true,
      showProgress: true,
      popoverClass: isEn
        ? 'bosla-driver-popover bosla-driver-ltr'
        : 'bosla-driver-popover bosla-driver-rtl',
      progressText: isEn ? '{{current}} of {{total}}' : '{{current}} من {{total}}',
      nextBtnText: isEn ? 'Next' : 'التالي',
      prevBtnText: isEn ? 'Back' : 'السابق',
      doneBtnText: isEn ? 'Finish' : 'إنهاء',
      closeBtnLabel: isEn ? 'Close tour' : 'إغلاق الجولة',
      onDoneClick: (_el, _step, opts) => {
        markSeen();
        opts.driver.destroy();
      },
      onDestroyed: () => {
        markSeen();
        driverRef.current = null;
        requestAnimationFrame(() => triggerRef.current?.focus({ preventScroll: true }));
      },
      steps: driverSteps,
    });

    driverRef.current = instance;
    instance.drive();
  }

  return (
    <button
      ref={triggerRef}
      type="button"
      data-testid="dashboard-tour-trigger"
      onClick={() => void start()}
      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-bosla-borderActive/60 bg-bosla-surface px-3 text-xs font-bold text-bosla-ink hover:bg-[var(--bosla-surface-raised)] hover:border-bosla-borderActive transition-colors cursor-pointer whitespace-nowrap"
    >
      <CircleHelp className="h-4 w-4 text-[var(--bosla-accent)] shrink-0" aria-hidden="true" />
      <span>{isEn ? 'Start tour' : 'ابدأ الجولة'}</span>
      {!hasSeen && (
        <span
          aria-hidden="true"
          className="h-2 w-2 rounded-full bg-[#5E22DC] dark:bg-[#C084FC]"
        />
      )}
    </button>
  );
}
