"use client";

import dynamic from "next/dynamic";
import { useEffect, useState, type ReactNode } from "react";
import { useAuth } from "@/lib/auth-context";
import { useI18n } from "@/i18n/I18nProvider";
import { apiFetch } from "@/lib/api";

const Player = dynamic(() =>
  import("./BoslaHlsPlayer").then((module) => module.BoslaHlsPlayer),
);

type CoursePlayer = {
  course: { id: string };
  introVideo?: {
    id: string;
    status: string;
    durationSeconds?: number;
    posterUrl?: string | null;
  } | null;
};

export function CourseIntroPreview({
  lessons,
  courseId,
  slug,
  introId,
  posterUrl,
  children,
}: {
  lessons: readonly { id: string; videoAssetId: string; durationSeconds: number; title: string }[];
  courseId: string;
  slug: string;
  introId?: string;
  posterUrl?: string;
  children: ReactNode;
}) {
  const { user, isLoading, requiresPasskeyEnrollment } = useAuth();
  const [preview, setPreview] = useState<{
    viewer: string;
    course: string;
    video: NonNullable<CoursePlayer["introVideo"]>;
  }>();
  const { isEn } = useI18n();
  const viewer = user?.id;
  const [selected, setSelected] = useState<string>();
  const [checkedViewer, setCheckedViewer] = useState<string>();

  useEffect(() => {
    if (!introId || !viewer || isLoading || requiresPasskeyEnrollment) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      controller.abort();
      setCheckedViewer(viewer);
    }, 6000);
    // The catalog is public. Only the authenticated player response grants access to the intro.
    apiFetch<CoursePlayer>(
      "/learning/courses/" + encodeURIComponent(slug) + "/player",
      {
        signal: controller.signal,
      },
    )
      .then(({ course, introVideo }) => {
        if (
          !controller.signal.aborted &&
          course.id === courseId &&
          introVideo?.id === introId &&
          introVideo.status === "READY"
        ) {
          setPreview({ viewer, course: courseId, video: introVideo });
        }
      })
      .catch(() => { /* Keep the public preview available. */ })
      .finally(() => {
        window.clearTimeout(timer);
        if (!controller.signal.aborted) setCheckedViewer(viewer);
      });
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [viewer, isLoading, requiresPasskeyEnrollment, courseId, slug, introId]);

  if (isLoading || requiresPasskeyEnrollment ||
    (viewer && introId && checkedViewer !== viewer)) return children;

  const intro = preview && viewer && preview.viewer === viewer &&
    preview.course === courseId && preview.video.id === introId ? preview.video : undefined;
  const lesson = lessons.find(item => item.id === selected) ?? (intro ? undefined : lessons[0]);
  if (!lesson && !intro) return children;

  return (
    <div data-testid="course-page-intro" className="bosla-preserve-dark min-w-0 bg-bosla-deep">
      <Player
        key={lesson?.id ?? 'intro:' + introId}
        playbackMode={lesson ? 'lesson' : 'intro'}
        catalogPreview
        startPlaying
        courseId={courseId}
        lessonId={lesson?.id ?? 'intro:' + courseId}
        videoAssetId={lesson?.videoAssetId ?? introId}
        initialVideoStatus={lesson ? undefined : 'READY'}
        durationSeconds={lesson?.durationSeconds ?? intro?.durationSeconds ?? 0}
        posterUrl={lesson ? posterUrl : intro?.posterUrl || posterUrl}
        onPlaybackFailure={!lesson && lessons.length ? () => setSelected(lessons[0].id) : undefined}
      />
      {lessons.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 p-3 text-xs text-white">
          <span>{isEn ? 'Free preview' : 'معاينة مجانية'}</span>
          {[...(intro ? [{ id: '', title: isEn ? 'Course introduction' : 'مقدمة الكورس' }] : []), ...lessons]
            .map(item => (
              <button key={item.id} type="button" aria-pressed={(lesson?.id ?? '') === item.id}
                className="min-h-10 max-w-full break-words rounded-lg border border-white/30 px-3 hover:bg-white/10 aria-pressed:bg-white aria-pressed:text-slate-950"
                onClick={() => setSelected(item.id || undefined)}>{item.title}</button>
            ))}
        </div>
      )}
    </div>
  );
}
