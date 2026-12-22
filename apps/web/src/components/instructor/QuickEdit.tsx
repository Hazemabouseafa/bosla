"use client";
import { useEffect, useRef, useId, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import dynamic from "next/dynamic";
import { LessonCaptions } from './LessonCaptions';
import { AttachmentPreview, FilePreview, UploadSuccess } from './UploadFeedback';
import { observeUploads } from '@/lib/video-uploads';
import { Pencil } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useI18n } from "@/i18n/I18nProvider";
import { useModalDialog } from "@/components/ui/useModalDialog";
import {
  AlertBanner,
  Button,
  inputClassName,
} from "@/components/ui/primitives";

const VideoChunkUploader = dynamic(() =>
  import("./VideoChunkUploader").then((m) => m.VideoChunkUploader),
);

type Resource = {
  id: string;
  titleAr: string;
  titleEn?: string | null;
  durationSeconds?: number | null;
};
type Editable = {
  attachments?: { id: string; titleAr: string }[];
  descriptionEn?: string | null;
  articleContentEn?: string | null;
  durationSeconds?: number;
  isFreePreview?: boolean;
  videoAssetId?: string | null;
  quizId?: string | null;
  videoAsset?: Resource | null;
  quiz?: Resource | null;
  titleAr: string;
  titleEn?: string | null;
  descriptionAr?: string | null;
  articleContentAr?: string | null;
  type?: string;
  status?: string;
};
type UpdatedCourse = {
  id: string;
  draftVersion: Editable & {
    sections?: { lessons: (Editable & { id: string })[] }[];
  };
};
type Props = {
  courseId: string;
  item: Editable;
  lessonId?: string;
  disabled?: boolean;
  videos?: Resource[];
  quizzes?: Resource[];
  freeCourse?: boolean;
  onUploaded?: (asset: Resource) => void;
  onAttachments?: (updated?: Editable) => void;
  onSaved: (course: UpdatedCourse) => void;
};
export function QuickEdit({
  courseId,
  item,
  lessonId,
  disabled,
  onSaved,
  videos = [],
  quizzes = [],
  freeCourse,
  onUploaded,
  onAttachments,
}: Props) {
  const { isEn, formatApiError } = useI18n();
  const { user, pushToast } = useAuth();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [kind, setKind] = useState(item?.type);
  const [video, setVideo] = useState("");
  const [quiz, setQuiz] = useState("");
  const [duration, setDuration] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [showUploader, setShowUploader] = useState(false);
  const [captionBusy, setCaptionBusy] = useState(false);
  const [localPreview, setLocalPreview] = useState<File>();
  const [uploaded, setUploaded] = useState("");
  const locked = busy || uploading || captionBusy;
  const uploadScope = 'lesson:' + courseId + ':' + lessonId;
  useEffect(() => {
    if (!user || !lessonId || !item) return;
    return observeUploads(user.id, uploadScope, () => {
      if (open) return;
      setKind(item.type); setVideo(item.videoAssetId ?? "");
      setDuration(item.durationSeconds ?? 0); setQuiz(item.quizId ?? "");
      setShowUploader(true); setOpen(true);
    });
  }, [user?.id, lessonId, uploadScope, open, item]);
  const dialog = useModalDialog(open && !lessonId);
  const panelId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    if (lessonId && open) {
      panel.current?.focus({ preventScroll: true });
      trigger.current?.scrollIntoView({ block: "start" });
    }
  }, [lessonId, open]);
  const heading = useId();
  if (!item || item.status === "SUBMITTED_FOR_REVIEW") return null;
  const action = lessonId
    ? isEn
      ? "Edit lesson"
      : "تعديل الدرس"
    : isEn
      ? "Rename course"
      : "تعديل اسم الكورس";
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    event.stopPropagation();
    if (locked || disabled) return;
    const data = new FormData(event.currentTarget);
    const patch: Record<string, string | number | boolean | null> = {};
    for (const key of [
      "titleAr",
      "titleEn",
      "descriptionAr",
      "descriptionEn",
      "articleContentAr",
      "articleContentEn",
    ] as const) {
      if (!data.has(key)) continue;
      const value = String(data.get(key)).trim();
      if (key === "titleAr" && value.length < (lessonId ? 2 : 3)) {
        setError(
          isEn
            ? "Enter a longer name."
            : lessonId
              ? "اكتب حرفين على الأقل."
              : "اكتب ٣ حروف على الأقل.",
        );
        return;
      }
      if (value !== (item[key] ?? "").trim()) patch[key] = value;
    }
    const attachments =
      (event.nativeEvent as SubmitEvent).submitter?.getAttribute("name") ===
      "attachments";
    if (lessonId) {
      if (
        kind === "ARTICLE" &&
        !String(data.get("articleContentAr") ?? "").trim()
      ) {
        setError(isEn ? "Enter the lesson text." : "اكتب نص الدرس.");
        return;
      }
      if (kind !== item.type && kind) {
        patch.type = kind;
        if (item.type === "VIDEO") patch.videoAssetId = null;
        if (item.type === "QUIZ") patch.quizId = null;
        if (item.type === "ARTICLE") {
          patch.articleContentAr = null;
          patch.articleContentEn = null;
        }
      }
      if (kind === "VIDEO" && video !== item.videoAssetId)
        patch.videoAssetId = video;
      if (kind === "QUIZ" && quiz !== item.quizId) patch.quizId = quiz;
      const preview = freeCourse || data.has("isFreePreview");
      if (!freeCourse && preview !== Boolean(item.isFreePreview))
        patch.isFreePreview = preview;
      if (duration !== (item.durationSeconds ?? 0))
        patch.durationSeconds = duration;
    }
    if (!Object.keys(patch).length) {
      setOpen(false);
      if (attachments) onAttachments?.();
      return;
    }
    setBusy(true);
    setError("");
    try {
      const updated = await apiFetch<UpdatedCourse>(
        "/instructor/courses/" +
          courseId +
          (lessonId ? "/lessons/" + lessonId : "/draft"),
        { method: lessonId ? "PUT" : "PATCH", body: JSON.stringify(patch) },
      );
      if (attachments || !lessonId || !patch.videoAssetId) setOpen(false);
      setLocalPreview(undefined);
      onSaved(updated);
      if (attachments)
        onAttachments?.(
          updated.draftVersion.sections
            ?.flatMap((section) => section.lessons)
            .find((lesson) => lesson.id === lessonId),
        );
      pushToast(
        isEn ? "Draft updated" : "تم حفظ التعديل في المسودة",
        "success",
      );
    } catch (e) {
      const problem = e as { code?: string; message?: string };
      setError(
        formatApiError(problem?.code, problem?.message) ||
          (isEn ? "Save failed. Try again." : "تعذر الحفظ. حاول مرة تانية."),
      );
    } finally {
      setBusy(false);
    }
  }
  function close() {
    if (locked) return;
    setLocalPreview(undefined);
    setOpen(false);
    if (lessonId) trigger.current?.focus();
  }
  const form = open ? (
    <form onSubmit={save} className="space-y-5">
      <h2 id={heading} className="text-xl font-bold">
        {action}
      </h2>
      <div className="grid min-w-0 gap-4 sm:grid-cols-2">
        <label className="block">
          {isEn ? "Arabic name" : lessonId ? "اسم الدرس" : "اسم الكورس"}
          <input
            autoFocus={!lessonId}
            onFocus={(e) => e.target.select()}
            className={inputClassName + " mt-2"}
            name="titleAr"
            dir="auto"
            defaultValue={item.titleAr}
            minLength={lessonId ? 2 : 3}
            maxLength={200}
            required
          />
        </label>
        <div>
          <label className="block">
            {isEn ? "English name" : "الاسم بالإنجليزية"}
            <input
              name="titleEn"
              dir="ltr"
              className={inputClassName + " mt-2"}
              defaultValue={item.titleEn ?? ""}
              maxLength={200}
            />
          </label>
        </div>
      </div>
      {lessonId && (
        <label className="block">
          {isEn ? "Lesson description" : "وصف الدرس"}
          <textarea
            rows={3}
            className={inputClassName + " mt-2"}
            name="descriptionAr"
            defaultValue={item.descriptionAr ?? ""}
          />
        </label>
      )}
      {lessonId && (
        <>
          <label className="block">
            {isEn ? "English description" : "الوصف بالإنجليزية"}
            <textarea
              name="descriptionEn"
              dir="ltr"
              rows={2}
              className={inputClassName + " mt-2"}
              defaultValue={item.descriptionEn ?? ""}
            />
          </label>
          <div>
            <label>
              {isEn ? "Lesson type" : "نوع الدرس"}
              <select
                className={inputClassName + " mt-2"}
                name="type"
                value={kind}
                disabled={locked}
                onChange={(e) => setKind(e.target.value)}
              >
                <option value="VIDEO">{isEn ? "Video" : "فيديو"}</option>
                <option value="ARTICLE">{isEn ? "Article" : "درس نصي"}</option>
                <option value="QUIZ">{isEn ? "Quiz" : "اختبار"}</option>
              </select>
            </label>
          </div>
          {kind !== item.type && (
            <AlertBanner tone="warning">
              {isEn
                ? "Saving replaces the previous lesson content. Attachments stay linked."
                : "عند الحفظ هيتم استبدال المحتوى السابق للدرس مع الاحتفاظ بالمرفقات."}
            </AlertBanner>
          )}
          <div hidden={kind !== "ARTICLE"} className="space-y-4">
            {(["Ar", "En"] as const).map((lang) => (
              <label key={lang} className="block">
                {lang === "Ar"
                  ? isEn
                    ? "Arabic lesson text"
                    : "نص الدرس بالعربية"
                  : isEn
                    ? "English lesson text"
                    : "نص الدرس بالإنجليزية"}
                <textarea
                  rows={6}
                  dir={lang === "Ar" ? "rtl" : "ltr"}
                  className={inputClassName + " mt-2"}
                  name={"articleContent" + lang}
                  required={lang === "Ar" && kind === "ARTICLE"}
                  disabled={kind !== "ARTICLE"}
                  defaultValue={item[`articleContent${lang}`] ?? ""}
                />
              </label>
            ))}
          </div>
          {kind === "VIDEO" && (
            <div className="space-y-3">
              <label className="block">
                {isEn ? "Lesson video" : "فيديو الدرس"}
                <select
                  required
                  name="videoAssetId"
                  className={inputClassName + " mt-2"}
                  value={video}
                  onChange={(e) => {
                    setVideo(e.target.value);
                    const seconds = videos.find(
                      (v) => v.id === e.target.value,
                    )?.durationSeconds;
                    setDuration(seconds ?? 0);
                  }}
                >
                  <option value="">
                    {isEn ? "Choose a video" : "اختر فيديو"}
                  </option>
                  {video && !videos.some((v) => v.id === video) && (
                    <option value={video}>
                      {item.videoAsset?.titleAr ||
                        (isEn ? "Current video" : "الفيديو الحالي")}
                    </option>
                  )}
                  {videos.map((v) => (
                    <option key={v.id} value={v.id}>
                      {(isEn && v.titleEn) || v.titleAr}
                    </option>
                  ))}
                </select>
              </label>
              {uploaded && uploaded === video && <UploadSuccess />}
              {localPreview && uploaded === video && item.videoAssetId !== video && <FilePreview file={localPreview} />}
              {video && lessonId && video === item.videoAssetId && !showUploader && (
                <LessonCaptions key={video} lessonId={lessonId} videoAssetId={video} onBusy={setCaptionBusy} />
              )}
              {video && video !== item.videoAssetId && !showUploader && <p className="text-sm text-bosla-muted">
                {isEn ? "Save this video to add subtitles." : "احفظ فيديو الدرس عشان تضيف الترجمة."}
              </p>}
              {showUploader ? (
                <VideoChunkUploader scope={uploadScope}
                  compact
                  allowMultiple={false}
                  onQueueBusy={setUploading}
                  onCompleted={(id, meta, file) => {
                    setLocalPreview(file);
                    if (!id) return;
                    if (meta) onUploaded?.({ ...meta, id });
                    setUploaded(id);
                    setVideo(id);
                    if (meta?.durationSeconds)
                      setDuration(meta.durationSeconds);
                    setUploading(false);
                    setShowUploader(false);
                  }}
                />
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowUploader(true)}
                >
                  {isEn ? "Upload new video" : "رفع فيديو جديد"}
                </Button>
              )}
            </div>
          )}
          {kind === "QUIZ" && (
            <label className="block">
              {isEn ? "Linked quiz" : "الاختبار المرتبط بالدرس"}
              <select
                required
                className={inputClassName + " mt-2"}
                name="quizId"
                value={quiz}
                onChange={(e) => setQuiz(e.target.value)}
              >
                <option value="">
                  {isEn ? "Select a quiz" : "اختر اختبارًا"}
                </option>
                {quiz && !quizzes.some((q) => q.id === quiz) && (
                  <option value={quiz}>
                    {item.quiz?.titleAr ||
                      (isEn ? "Current quiz" : "الاختبار الحالي")}
                  </option>
                )}
                {quizzes.map((q) => (
                  <option key={q.id} value={q.id}>
                    {(isEn && q.titleEn) || q.titleAr}
                  </option>
                ))}
              </select>
            </label>
          )}
          {item.attachments?.map(file => <AttachmentPreview key={file.id} id={file.id} titleAr={file.titleAr} />)}
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              name="isFreePreview"
              disabled={freeCourse}
              defaultChecked={freeCourse || item.isFreePreview}
            />
            {isEn ? "Free preview" : "إتاحة الدرس كمعاينة مجانية"}
          </label>
        </>
      )}
      <p className="text-sm leading-6 text-bosla-muted">
        {isEn
          ? "Changes stay in the draft until publication."
          : "التعديل هيتحفظ في المسودة ويظهر للمتدربين بعد النشر."}
      </p>
      {error && <AlertBanner tone="danger">{error}</AlertBanner>}
      <div className="flex flex-wrap gap-2 border-t border-bosla-line pt-4">
        <Button type="submit" disabled={locked || disabled}>
          {busy
            ? isEn
              ? "Saving…"
              : "جارٍ الحفظ…"
            : isEn
              ? "Save changes"
              : "حفظ التعديلات"}
        </Button>
        {onAttachments && (
          <Button
            type="submit"
            name="attachments"
            variant="secondary"
            disabled={locked || disabled}
          >
            {isEn ? "Save & manage files" : "حفظ وإدارة المرفقات"}
          </Button>
        )}
        <Button
          type="button"
          variant="outline"
          disabled={locked}
          onClick={close}
        >
          {isEn ? "Cancel" : "إلغاء"}
        </Button>
      </div>
    </form>
  ) : null;
  return (
    <>
      <button
        type="button"
        ref={trigger}
        aria-expanded={lessonId ? open : undefined}
        aria-controls={lessonId && open ? panelId : undefined}
        title={action}
        aria-label={action + " — " + item.titleAr}
        disabled={locked || (!open && disabled)}
        className="inline-flex size-10 scroll-mt-32 aria-expanded:bg-bosla-surfaceHover aria-expanded:text-bosla-ink shrink-0 items-center justify-center rounded-lg text-bosla-muted hover:bg-bosla-surfaceHover hover:text-bosla-ink disabled:opacity-50"
        onClick={(event) => {
          event.stopPropagation();
          if (open) return close();
          setError("");
          setKind(item.type);
          setVideo(item.videoAssetId ?? "");
          setQuiz(item.quizId ?? "");
          setDuration(item.durationSeconds ?? 0);
          setShowUploader(false);
          setOpen(true);
        }}
      >
        <Pencil aria-hidden className="size-4" />
      </button>
      {open &&
        (lessonId ? (
          <section
            id={panelId}
            ref={panel}
            tabIndex={-1}
            aria-labelledby={heading}
            className="order-last min-w-0 basis-full scroll-mt-28 border-t border-bosla-line py-4 text-sm text-bosla-ink"
            onKeyDown={(event) => {
              if (event.key === "Escape" && !event.defaultPrevented) {
                event.stopPropagation();
                event.preventDefault();
                close();
              }
            }}
          >
            {form}
          </section>
        ) : (
          createPortal(
            <dialog
              ref={dialog}
              aria-labelledby={heading}
              dir={isEn ? "ltr" : "rtl"}
              className="m-auto max-h-[90dvh] w-[min(32rem,92vw)] overflow-y-auto rounded-2xl border border-bosla-line bg-bosla-surface p-5 text-bosla-ink shadow-xl backdrop:bg-black/50 sm:p-7"
              onCancel={(event) => {
                event.preventDefault();
                close();
              }}
              onClick={(event) => event.stopPropagation()}
            >
              {form}
            </dialog>,
            document.body,
          )
        ))}
    </>
  );
}
