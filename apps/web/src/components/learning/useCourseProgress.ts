'use client';

import { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

interface CourseProgress {
  courseId: string;
  slug: string;
  titleAr: string;
  titleEn?: string | null;
  progressPercent: number;
  lastWatchedAt?: string | null;
}

export function useCourseProgress() {
  const { user } = useAuth();
  const owner = user?.role === 'STUDENT' ? user.id : undefined;
  const [snapshot, setSnapshot] = useState<{ owner: string; courses: CourseProgress[] }>();
  useEffect(() => {
    if (!owner) return;
    let active = true;
    apiFetch<{ continueWatching?: CourseProgress[]; enrolledCourses?: CourseProgress[] }>('/learning/dashboard')
      .then(data => {
        if (active && Array.isArray(data.continueWatching)) {
          const enrolled = new Map((data.enrolledCourses ?? []).map(item => [item.courseId, item]));
          const recent = data.continueWatching.map(item => ({ ...enrolled.get(item.courseId), ...item }));
          const courses = new Map(recent.map(item => [item.courseId, item]));
          for (const [id, course] of enrolled) {
            if (!courses.has(id)) courses.set(id, course);
          }
          setSnapshot({ owner, courses: Array.from(courses.values()).filter(c => c.slug && Number.isFinite(c.progressPercent)) });
        }
      }).catch(() => { /* The public catalog stays usable offline. */ });
    return () => { active = false; };
  }, [owner]);
  return snapshot && snapshot.owner === owner ? snapshot.courses : [];
}
