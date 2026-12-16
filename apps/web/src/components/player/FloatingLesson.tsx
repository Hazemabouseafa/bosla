'use client';

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { PictureInPicture2 } from 'lucide-react';

type PictureWindow = {
  requestWindow: (options: { width: number; height: number }) => Promise<Window>;
};

export function FloatingLesson({ children, isEn }: { children: React.ReactNode; isEn: boolean }) {
  const inline = useRef<HTMLDivElement>(null);
  const floating = useRef<Window | null>(null);
  const [host, setHost] = useState<HTMLDivElement>();
  const [detached, setDetached] = useState(false);
  const [unsupported, setUnsupported] = useState(false);
  const api = typeof window === 'undefined' ? undefined :
    (window as Window & { documentPictureInPicture?: PictureWindow }).documentPictureInPicture;

  useEffect(() => {
    const node = document.createElement('div');
    inline.current?.append(node);
    setHost(node);
    return () => {
      node.remove();
      floating.current?.close();
    };
  }, []);

  const toggle = async () => {
    if (floating.current) { floating.current.close(); return; }
    if (!api || !host) return;
    try {
      const child = await api.requestWindow({ width: 550, height: 460 });
      if (!inline.current) { child.close(); return; }
      floating.current = child;
      const doc = child.document;
      doc.dir = document.dir;
      doc.documentElement.lang = document.documentElement.lang;
      document.querySelectorAll('link[rel="stylesheet"], style').forEach(el => doc.head.append(el.cloneNode(true)));
      doc.body.style.cssText = 'background:#030718;margin:0';
      child.addEventListener('pagehide', () => {
        floating.current = null;
        if (inline.current) {
          inline.current.append(host);
          setDetached(false);
        }
      }, { once: true });
      // Move the whole React portal, keeping the original player, controls and watermark together.
      doc.body.append(host);
      setDetached(true);
    } catch {
      floating.current?.close();
      setUnsupported(true);
    }
  };

  return (
    <>
      <div ref={inline} />
      {host && createPortal(children, host)}
      {host && api && (
        <button type="button" onClick={() => void toggle()} aria-pressed={detached}
          className="flex min-h-11 items-center gap-2 px-4 text-sm font-semibold text-bosla-tealText hover:underline sm:px-0">
          <PictureInPicture2 size={17} />
          {detached ? (isEn ? 'Return video to page' : 'رجّع الفيديو للصفحة') : (isEn ? 'Floating window' : 'نافذة عائمة')}
        </button>
      )}
      {unsupported && <p role="status" className="px-4 text-sm text-bosla-muted">{isEn ? 'Floating window unavailable' : 'تعذر فتح النافذة العائمة'}</p>}
    </>
  );
}
