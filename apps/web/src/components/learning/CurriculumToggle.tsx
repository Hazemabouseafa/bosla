'use client';

import { useEffect, useState } from 'react';

export function CurriculumToggle({ isEn }: { isEn: boolean }) {
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    const list = document.getElementById('course-modules');
    if (!list) return;
    const sync = () => setExpanded(!list.querySelector('details:not([open])'));
    sync();
    list.addEventListener('toggle', sync, true);
    return () => list.removeEventListener('toggle', sync, true);
  }, []);

  return (
    <button type="button" aria-controls="course-modules" aria-expanded={expanded}
      className="min-h-11 text-sm font-bold text-bosla-tealText hover:underline"
      onClick={() => {
        document.querySelectorAll<HTMLDetailsElement>('#course-modules details').forEach((module) => {
          module.open = !expanded;
        });
      }}>
      {expanded ? (isEn ? 'Collapse all sections' : 'طي كل الأقسام') : (isEn ? 'Expand all sections' : 'فتح كل الأقسام')}
    </button>
  );
}
