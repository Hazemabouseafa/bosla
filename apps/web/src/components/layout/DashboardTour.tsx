'use client';

import { useEffect, useRef, useState } from 'react';
import { CircleHelp, X } from 'lucide-react';

type TourStep = { target: string; title: string; detail: string };
type Spotlight = { top: number; left: number; width: number; height: number };

export function DashboardTour({ steps, isEn }: { steps: TourStep[]; isEn: boolean }) {
  const trigger = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const [index, setIndex] = useState(-1);
  const [spot, setSpot] = useState<Spotlight | null>(null);
  const step = steps[index];

  function start() {
    dialog.current?.showModal();
    setIndex(0);
  }

  function close() {
    dialog.current?.close();
    setIndex(-1);
    trigger.current?.focus();
  }

  useEffect(() => {
    if (!step) return;
    title.current?.focus({ preventScroll: true });
    const anchor = document.querySelector<HTMLElement>(`[data-bosla-tour="${step.target}"]`);
    if (!anchor?.getClientRects().length) {
      setSpot(null);
      return;
    }
    const update = () => {
      const { top, bottom, left, right } = anchor.getBoundingClientRect();
      const clipped = {
        top: Math.max(4, top - 5), left: Math.max(4, left - 5),
        bottom: Math.min(window.innerHeight - 4, bottom + 5),
        right: Math.min(window.innerWidth - 4, right + 5),
      };
      setSpot(clipped.bottom > clipped.top && clipped.right > clipped.left
        ? { top: clipped.top, left: clipped.left,
            width: clipped.right - clipped.left, height: clipped.bottom - clipped.top }
        : null);
    };
    anchor.scrollIntoView({ behavior: 'instant', block: 'center', inline: 'nearest' });
    update();
    const resize = new ResizeObserver(update);
    resize.observe(anchor);
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      resize.disconnect();
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [step?.target]);

  const showTop = spot && spot.top > 270;
  return (
    <>
      <button ref={trigger} type="button" onClick={start}
        className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-bosla-line px-3 text-xs font-bold text-bosla-ink hover:bg-[var(--bosla-surface-raised)]">
        <CircleHelp className="h-4 w-4" aria-hidden="true" />
        {isEn ? 'Start tour' : 'ابدأ الجولة'}
      </button>
      <dialog ref={dialog} aria-labelledby="bosla-tour-heading" onCancel={(event) => { event.preventDefault(); close(); }}
        className="bosla-dashboard-tour fixed inset-0 m-0 h-full max-h-none w-full max-w-none overflow-hidden bg-transparent p-0 text-bosla-ink backdrop:bg-transparent">
        {step && <>
          {spot ? <div aria-hidden="true" className="pointer-events-none fixed rounded-xl border-2 border-violet-300 shadow-[0_0_0_200vmax_rgba(5,8,22,.76)]" style={spot} />
            : <div className="absolute inset-0 bg-slate-950/75" aria-hidden="true" />}
          <section className={`absolute inset-x-4 mx-auto max-w-md rounded-2xl border border-bosla-line bg-bosla-surface p-5 shadow-2xl ${showTop ? 'top-4' : 'bottom-4'}`}>
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-bold text-bosla-muted">{index + 1} / {steps.length}</p>
              <button type="button" onClick={close} aria-label={isEn ? 'Close tour' : 'أغلق الجولة'}
                className="grid size-10 place-items-center rounded-lg hover:bg-[var(--bosla-surface-raised)]"><X className="size-5" /></button>
            </div>
            <h2 ref={title} id="bosla-tour-heading" tabIndex={-1} className="text-xl font-extrabold">{step.title}</h2>
            <p className="mt-2 text-sm leading-7 text-bosla-muted">{step.detail}</p>
            <div className="mt-4 flex items-center justify-between gap-3">
              <button type="button" onClick={() => index === 0 ? close() : setIndex(index - 1)} className="min-h-11 px-2 text-sm font-bold">
                {index === 0 ? (isEn ? 'Skip' : 'تخطّي') : (isEn ? 'Back' : 'السابق')}
              </button>
              <button type="button" onClick={() => index + 1 < steps.length ? setIndex(index + 1) : close()}
                className="min-h-11 rounded-xl bg-[var(--bosla-accent)] px-5 text-sm font-bold text-white">
                {index + 1 === steps.length ? (isEn ? 'Finish' : 'إنهاء') : (isEn ? 'Next' : 'التالي')}
              </button>
            </div>
          </section>
        </>}
      </dialog>
    </>
  );
}
