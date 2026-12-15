const ARABIC_DIACRITICS_OR_TATWEEL_RE = /(?:\u0640|\u064B|\u064C|\u064D|\u064E|\u064F|\u0650|\u0651|\u0652|\u0670)/g;

export function normalizeSearch(value: string) {
  return value.toLowerCase().replace(ARABIC_DIACRITICS_OR_TATWEEL_RE, '').replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي').replace(/\s+/g, ' ').trim();
}

interface Lesson {
  id: string;
  stableKey: string;
  hasAccess: boolean;
}

interface Progress {
  lessonStableKey: string;
  lastWatchedAt: string;
  isCompleted: boolean;
}

export function chooseLesson(lessons: Lesson[], progress: Progress[], requested: string | null) {
  // Explicit links can also open the existing locked lesson / enrollment screen.
  if (requested && lessons.some((lesson) => lesson.id === requested)) return requested;
  const available = lessons.filter((lesson) => lesson.hasAccess);
  const byKey = new Map(progress.map((row) => [row.lessonStableKey, row]));
  const unfinished = available.filter((lesson) => !byKey.get(lesson.stableKey)?.isCompleted);
  const latest = (list: Lesson[]) => list.reduce<Lesson | undefined>((best, item) => {
    const date = byKey.get(item.stableKey)?.lastWatchedAt;
    const previous = best && byKey.get(best.stableKey)?.lastWatchedAt;
    return date && (!previous || Date.parse(date) > Date.parse(previous)) ? item : best;
  }, undefined);
  const last = latest(available);
  const remaining = new Set(unfinished);
  const next = available.slice(last ? available.indexOf(last) + 1 : 0).find((item) => remaining.has(item));
  return (latest(unfinished) ?? next ?? unfinished[0] ?? last ?? available[0] ?? lessons[0])?.id ?? null;
}
