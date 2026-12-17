"use client";

import dynamic from "next/dynamic";
import { useEffect, useState, type ReactNode } from "react";
import { useAuth } from "@/lib/auth-context";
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
  courseId,
  slug,
  introId,
  posterUrl,
  children,
}: {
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
  const viewer = user?.id;

  useEffect(() => {
    if (!introId || !viewer || isLoading || requiresPasskeyEnrollment) return;
    const controller = new AbortController();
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
      .catch(() => {
        /* Keep the cover and manual entry link available. */
      });
    return () => controller.abort();
  }, [viewer, isLoading, requiresPasskeyEnrollment, courseId, slug, introId]);

  if (
    !preview ||
    !viewer ||
    isLoading ||
    requiresPasskeyEnrollment ||
    preview.viewer !== viewer ||
    preview.course !== courseId ||
    preview.video.id !== introId
  )
    return children;

  return (
    <div
      data-testid="course-page-intro"
      className="bosla-preserve-dark min-w-0 bg-bosla-deep"
    >
      <Player
        key={introId}
        playbackMode="intro"
        startPlaying
        courseId={courseId}
        lessonId={"intro:" + courseId}
        videoAssetId={introId}
        initialVideoStatus="READY"
        durationSeconds={preview.video.durationSeconds ?? 0}
        posterUrl={preview.video.posterUrl || posterUrl}
      />
    </div>
  );
}
