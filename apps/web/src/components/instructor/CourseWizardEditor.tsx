'use client';
import { QuickEdit } from '@/components/instructor/QuickEdit';

import { ConfirmRemoval } from '@/components/ui/ConfirmRemoval';

import { BoslaHlsPlayer } from '@/components/player/BoslaHlsPlayer';
import { TextInput, SelectInput, TextArea } from '@/components/ui/FormControls';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  FileDown,
  FileVideo,
  Image as ImageIcon,
  Layers,
  Loader2,
  Lock,
  PlayCircle,
  Plus,
  Save,
  Send,
  Unlock,
  Upload,
} from 'lucide-react';
import { evaluateCourseWizardCompleteness, slugifyTitle } from '@bosla/shared';
import {
  apiFetch,
  API_BASE_URL,
  difficultyLabelAr,
  ensureCsrfToken,
  uploadCourseImage,
} from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useI18n } from '@/i18n/I18nProvider';
import { observeUploads } from '@/lib/video-uploads';
import { FilePreview, UploadSuccess } from './UploadFeedback';
import {
  VideoChunkUploader,
  type UploadedVideoReadyMeta,
} from '@/components/instructor/VideoChunkUploader';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  Field,
  selectClassName,
} from '@/components/ui/primitives';

export type WizardStepNumber = 1 | 2 | 3 | 4;
type AutoSaveState = 'IDLE' | 'SAVING' | 'SAVED' | 'ERROR';

function formatWizardIssueLabel(labelAr: string, isEn: boolean): string {
  if (!isEn) return labelAr;
  if (labelAr.includes('عنوان الكورس قصير')) {
    return 'Course title is too short (must be at least 3 characters)';
  }
  if (labelAr.includes('وصف الكورس مطلوب')) {
    return 'Course description is required (at least 10 characters to describe learning outcomes)';
  }
  if (labelAr.includes('صورة غلاف رئيسية')) {
    return 'Select or upload a primary cover image for the course card';
  }
  if (labelAr.includes('بدون عنوان واضح')) {
    return 'A lesson in the curriculum is missing a clear title';
  }
  if (labelAr.includes('أضف درساً واحداً على الأقل')) {
    return 'Add at least one lesson to the course curriculum before publishing';
  }
  const quoted = labelAr.match(/"([^"]+)"/)?.[1];
  if (labelAr.includes('لم يُربط بملف فيديو')) {
    return quoted
      ? `Video lesson "${quoted}" is not linked to an uploaded video file`
      : 'A video lesson is not linked to an uploaded video file';
  }
  if (labelAr.includes('فشل تجهيز الفيديو')) {
    return quoted
      ? `Video processing failed for lesson "${quoted}" — please re-transcode or replace it`
      : 'Video processing failed for a lesson — please re-transcode or replace it';
  }
  if (labelAr.includes('ما زال قيد التجهيز')) {
    return quoted
      ? `Video for lesson "${quoted}" is still processing for adaptive streaming`
      : 'A lesson video is still processing for adaptive streaming';
  }
  if (labelAr.includes('لم يُحدد له اختبار')) {
    return quoted
      ? `Quiz lesson "${quoted}" does not have a quiz assigned`
      : 'A quiz lesson does not have a quiz assigned';
  }
  if (labelAr.includes('متاحاً ضمن العضوية')) {
    return 'A paid course must be included in membership or available for individual purchase';
  }
  if (labelAr.includes('أكبر من صفر')) {
    return 'Enter an individual purchase price greater than 0 EGP or switch the course to free';
  }
  return labelAr;
}

export interface CourseWizardEditorProps {
  mode: 'admin' | 'instructor';
  initialCourseId?: string | null;
  categories?: any[];
  instructors?: any[];
  onCourseCreated?: (courseId: string) => void;
  onCoursePublishedOrSubmitted?: (course: any) => void;
  onClose?: () => void;
}

export function CourseWizardEditor({
  mode,
  initialCourseId = null,
  categories: propCategories,
  instructors: propInstructors,
  onCourseCreated,
  onCoursePublishedOrSubmitted,
  onClose,
}: CourseWizardEditorProps) {
  const { user, pushToast } = useAuth();
  const { isEn, formatNumber, formatEgp, formatTime, pick } = useI18n();

  const [courseId, setCourseId] = useState<string | null>(initialCourseId);
  const [course, setCourse] = useState<any | null>(null);
  const [categories, setCategories] = useState<any[]>(propCategories ?? []);
  const [instructors, setInstructors] = useState<any[]>(propInstructors ?? []);
  const [videos, setVideos] = useState<any[]>([]);
  const [quizzes, setQuizzes] = useState<any[]>([]);
  const [loading, setLoading] = useState<boolean>(Boolean(initialCourseId));

  // Keep existing deep links while opening saved courses on the curriculum.
  const [step, setStep] = useState<WizardStepNumber>(() => {
    if (initialCourseId && typeof window !== 'undefined') {
      const s = Number(new URLSearchParams(window.location.search).get('step'));
      if (s === 1 || s === 2 || s === 3 || s === 4) return s;
    }
    return initialCourseId ? 3 : 1;
  });
  const [autoSaveState, setAutoSaveState] = useState<AutoSaveState>('IDLE');
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  // Step 1: Course Info
  const [titleEn, setTitleEn] = useState('');
  const [titleAr, setTitleAr] = useState('');
  const [subtitleAr, setSubtitleAr] = useState('');
  const [descriptionAr, setDescriptionAr] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [instructorId, setInstructorId] = useState('');
  const [difficulty, setDifficulty] = useState<'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED'>(
    'BEGINNER',
  );
  const [slug, setSlug] = useState('');
  const [objectivesText, setObjectivesText] = useState('');
  const [requirementsText, setRequirementsText] = useState('');
  const [certificateMode, setCertificateMode] = useState<
    'AUTOMATIC_ON_COMPLETION' | 'COMPETENCY_REQUEST_REQUIRED'
  >('AUTOMATIC_ON_COMPLETION');

  // Step 2: Course Presentation (Cover, Card Thumbnail, Intro Video, Poster)
  const [thumbnailUrl, setThumbnailUrl] = useState('');
  const [coverFocalX, setCoverFocalX] = useState(50);
  const [coverFocalY, setCoverFocalY] = useState(50);
  const [coverFitMode, setCoverFitMode] = useState<'COVER' | 'CONTAIN'>('COVER');
  const [posterUrl, setPosterUrl] = useState('');
  const [introVideoAssetId, setIntroVideoAssetId] = useState('');
  const [introPreview, setIntroPreview] = useState<{ courseId: string; assetId: string } | null>(null);
  const [preparingIntro, setPreparingIntro] = useState(false);
  const [refreshingIntro, setRefreshingIntro] = useState(false);
  const [coverUploading, setCoverUploading] = useState(false);
  const [showIntroUploader, setShowIntroUploader] = useState(false);

  // Step 3: Curriculum & Lessons
  const [newSectionTitle, setNewSectionTitle] = useState('');
  const [activeSectionIdForLesson, setActiveSectionIdForLesson] = useState<string>('');
  const [lessonNames, setLessonNames] = useState({ VIDEO: '', ARTICLE: '', QUIZ: '' });
  const [newLessonType, setNewLessonType] = useState<'VIDEO' | 'ARTICLE' | 'QUIZ'>('VIDEO');
  const newLessonTitle = lessonNames[newLessonType];
  const setNewLessonTitle = (value: string) => setLessonNames((prev) => ({ ...prev, [newLessonType]: value }));
  const [videoChapters, setVideoChapters] = useState('');
  const [newLessonDurationMin, setNewLessonDurationMin] = useState(10);
  const [newLessonVideoId, setNewLessonVideoId] = useState('');
  const [newLessonQuizId, setNewLessonQuizId] = useState('');
  const [showInlineQuizCreator, setShowInlineQuizCreator] = useState(false);
  const [quizTitleAr, setQuizTitleAr] = useState('');
  const [quizPassingPercent, setQuizPassingPercent] = useState('70');
  const [quizQuestionTextAr, setQuizQuestionTextAr] = useState('');
  const [quizOptionA, setQuizOptionA] = useState('');
  const [quizOptionB, setQuizOptionB] = useState('');
  const [quizOptionC, setQuizOptionC] = useState('');
  const [quizCorrectOptionId, setQuizCorrectOptionId] = useState<'a' | 'b' | 'c'>('a');
  const [quizCreatingBusy, setQuizCreatingBusy] = useState(false);
  const [newLessonFreePreview, setNewLessonFreePreview] = useState(false);
  const [composer, setComposer] = useState<'section' | 'lesson' | null>(null);
  const [uploadMode, setUploadMode] = useState(true);
  const [articleText, setArticleText] = useState('');
  const [adding, setAdding] = useState(false);
  const studio = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLDivElement>(null);
  const [uploadBusy, setUploadBusy] = useState(false);
  const [linkingCount, setLinkingCount] = useState(0);
  const videosPending = uploadBusy || linkingCount > 0;
  const videoQueue = useRef(Promise.resolve());
  const [lastCover, setLastCover] = useState('');
  const [lastIntro, setLastIntro] = useState('');
  const [lastAttachment, setLastAttachment] = useState<{ id: string; name: string }>();
  useEffect(() => {
    if (!courseId || !user) return;
    const restored = new Set<string>();
    const off = observeUploads(user.id, 'course:' + courseId, ({ job }) => {
      if (restored.has(job.localId)) return;
      restored.add(job.localId);
      setComposer('lesson'); setUploadMode(true);
    });
    const offIntro = observeUploads(user.id, 'intro:' + courseId, () => setShowIntroUploader(true));
    return () => { off(); offIntro(); };
  }, [courseId, user?.id]);
  const openComposer = (kind: 'lesson' | 'section', sectionId?: string) => {
    if (sectionId) setActiveSectionIdForLesson(sectionId);
    setComposer(kind);
    requestAnimationFrame(() => {
      composerRef.current?.scrollIntoView({ block: 'nearest' });
      composerRef.current?.querySelector<HTMLElement>('input:not([type=file]), button[aria-pressed=true]')?.focus({ preventScroll: true });
    });
  };
  const [movingLesson, setMovingLesson] = useState<string | null>(null);
  const [draggedLesson, setDraggedLesson] = useState<{
    sectionId: string;
    lessonId: string;
  } | null>(null);
  const [attachmentDrawerLesson, setAttachmentDrawerLesson] = useState<any | null>(null);
  const attachmentPanel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (attachmentDrawerLesson) {
      attachmentPanel.current?.focus({ preventScroll: true });
      attachmentPanel.current?.scrollIntoView({ block: 'center' });
    }
  }, [attachmentDrawerLesson]);
  const [attTitle, setAttTitle] = useState('');
  const [attFile, setAttFile] = useState<File | null>(null);
  const [attBusy, setAttBusy] = useState(false);

  // Step 4: Pricing, Availability & Preview
  const [isFree, setIsFree] = useState(false);
  const [priceUsd, setPriceUsd] = useState('');
  const [priceEgp, setPriceEgp] = useState('450');
  const [compareAtPriceEgp, setCompareAtPriceEgp] = useState('');
  const [includedInMembership, setIncludedInMembership] = useState(true);
  const [allowIndividualPurchase, setAllowIndividualPurchase] = useState(true);
  const [previewRole, setPreviewRole] = useState<'VISITOR' | 'STUDENT'>('VISITOR');

  // Action busy locks (prevent double submit)
  const [creatingDraft, setCreatingDraft] = useState(false);
  const [publishingBusy, setPublishingBusy] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);

  const hydratedCourseIdRef = useRef<string | null>(null);
  const dirtyRef = useRef<boolean>(false);
  const editRevision = useRef(0);
  const savedInstructor = useRef('');
  const savingMetadata = useRef(false);

  const storageBackupKey = useMemo(
    () => `bosla_course_wizard_backup_${courseId || 'new'}`,
    [courseId],
  );

  const hydrateFromCourse = useCallback((c: any) => {
    setCourse(c);
    const ver = c.draftVersion ?? c.publishedVersion;
    if (hydratedCourseIdRef.current !== c.id) {
      hydratedCourseIdRef.current = c.id;
      setTitleEn(ver?.titleEn ?? '');
      setTitleAr(ver?.titleAr ?? '');
      setSubtitleAr(ver?.subtitleAr ?? '');
      setDescriptionAr(ver?.descriptionAr ?? '');
      setCategoryId(c.categoryId ?? '');
      savedInstructor.current = c.instructorId ?? '';
      setInstructorId(savedInstructor.current);
      setDifficulty(c.difficulty ?? 'BEGINNER');
      setSlug(c.slug ?? '');
      setThumbnailUrl(ver?.thumbnailUrl ?? '');
      setCoverFocalX(Number.isFinite(Number(ver?.coverFocalX)) ? Number(ver.coverFocalX) : 50);
      setCoverFocalY(Number.isFinite(Number(ver?.coverFocalY)) ? Number(ver.coverFocalY) : 50);
      setCoverFitMode(ver?.coverFitMode === 'CONTAIN' ? 'CONTAIN' : 'COVER');
      setPosterUrl(ver?.posterUrl ?? '');
      setIntroVideoAssetId(ver?.introVideoId ?? ver?.introVideo?.id ?? ver?.introVideoAssetId ?? '');
      setObjectivesText(
        Array.isArray(ver?.learningObjectives) ? ver.learningObjectives.join('\n') : '',
      );
      setRequirementsText(
        Array.isArray(ver?.requirements) ? ver.requirements.join('\n') : '',
      );
      setCertificateMode(c.certificateMode ?? 'AUTOMATIC_ON_COMPLETION');
      setIsFree(Boolean(c.isFree));
      setPriceUsd(c.internationalPriceCents == null ? '' : String(c.internationalPriceCents / 100));
      setPriceEgp(String(Number(c.priceCents ?? 0) / 100));
      setCompareAtPriceEgp(
        c.compareAtPriceCents ? String(Number(c.compareAtPriceCents) / 100) : '',
      );
      setIncludedInMembership(c.includedInMembership !== false);
      setAllowIndividualPurchase(c.allowIndividualPurchase !== false);
    }
    const firstSecId = ver?.sections?.[0]?.id;
    if (firstSecId) {
      setActiveSectionIdForLesson((prev) => prev || firstSecId);
    }
  }, []);

  const loadWizardData = useCallback(
    async (targetId?: string | null) => {
      const idToLoad = targetId !== undefined ? targetId : courseId;
      try {
        const promises: Promise<any>[] = [
          apiFetch<any>('/instructor/videos').catch(() => ({ items: [] })),
          apiFetch<any[]>('/instructor/quizzes').catch(() => []),
        ];
        if (categories.length === 0) {
          promises.push(apiFetch<any[]>('/catalog/categories').catch(() => []));
        } else {
          promises.push(Promise.resolve(categories));
        }
        if (mode === 'admin' && instructors.length === 0) {
          promises.push(apiFetch<any[]>('/admin/instructors').catch(() => []));
        } else {
          promises.push(Promise.resolve(instructors));
        }
        if (idToLoad) {
          promises.push(apiFetch<any>(`/instructor/courses/${idToLoad}`));
        }

        const [vRes, quizzesRes, catsRes, instRes, courseRes] = await Promise.all(promises);
        setVideos(Array.isArray(vRes) ? vRes : vRes?.items ?? []);
        setQuizzes(Array.isArray(quizzesRes) ? quizzesRes : []);
        if (Array.isArray(catsRes) && catsRes.length > 0) {
          setCategories(catsRes);
          setCategoryId((prev) => prev || catsRes[0]?.id || '');
        }
        if (Array.isArray(instRes) && instRes.length > 0) {
          setInstructors(instRes);
          setInstructorId((prev) => prev || instRes[0]?.id || '');
        }
        if (courseRes) {
          hydrateFromCourse(courseRes);
        }
      } catch (err: any) {
        pushToast(
          err?.message ||
            (isEn ? 'Failed to load course wizard data' : 'تعذر تحميل بيانات محرر الكورس'),
          'error',
        );
      } finally {
        setLoading(false);
      }
    },
    [categories, courseId, hydrateFromCourse, instructors, mode, pushToast, isEn],
  );

  useEffect(() => {
    void loadWizardData(initialCourseId);
  }, [initialCourseId, loadWizardData]);

  // Build payload for saving draft metadata
  const buildMetadataPayload = useCallback(() => {
    const parsedPriceCents = isFree
      ? 0
      : Math.max(0, Math.round(Number(priceEgp || 0) * 100));
    const parsedCompareCents =
      !isFree && compareAtPriceEgp.trim()
        ? Math.max(0, Math.round(Number(compareAtPriceEgp) * 100))
        : null;

    const generatedSlug =
      slug.trim() ||
      `${slugifyTitle(titleAr.trim() || 'course', 'course')}-${Date.now()
        .toString(36)
        .slice(-4)}`;

    return {
      categoryId: categoryId || categories[0]?.id,
      ...(mode === 'admin' && instructorId ? { instructorId } : {}),
      slug: courseId ? (slug.trim() || undefined) : generatedSlug,
      titleAr: titleAr.trim(),
      titleEn: titleEn.trim() || null,
      subtitleAr: subtitleAr.trim() || undefined,
      descriptionAr: descriptionAr.trim(),
      difficulty,
      isFree,
      priceCents: parsedPriceCents,
      ...(mode === 'admin' ? { internationalPriceCents: !isFree && priceUsd.trim() ? Math.round(Number(priceUsd) * 100) : null } : {}),
      compareAtPriceCents: parsedCompareCents,
      includedInMembership: isFree ? true : includedInMembership,
      allowIndividualPurchase: isFree ? false : allowIndividualPurchase,
      certificateMode,
      thumbnailUrl: thumbnailUrl.trim() || null,
      coverFocalX,
      coverFocalY,
      coverFitMode,
      posterUrl: posterUrl.trim() || null,
      introVideoAssetId: introVideoAssetId || null,
      learningObjectives: objectivesText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
      requirements: requirementsText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
    };
  }, [
    allowIndividualPurchase,
    categories,
    categoryId,
    certificateMode,
    compareAtPriceEgp,
    descriptionAr,
    difficulty,
    includedInMembership,
    instructorId,
    introVideoAssetId,
    isFree,
    mode,
    objectivesText,
    posterUrl,
    priceEgp,
    priceUsd,
    requirementsText,
    slug,
    subtitleAr,
    thumbnailUrl,
    coverFocalX,
    coverFocalY,
    coverFitMode,
    titleAr,
    titleEn,
  ]);

  const performServerSave = useCallback(
    async (opts?: { silent?: boolean }): Promise<string | null> => {
      const revision = editRevision.current;
      const payload = buildMetadataPayload();

      // Backup to localStorage before network call
      if (typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(storageBackupKey, JSON.stringify(payload));
        } catch {
          // ignore storage quota
        }
      }

      if (!courseId) {
        // Need minimum fields to create initial draft on server
        const nextErrors: Record<string, string> = {};
        if (payload.titleAr.length < 3) {
          nextErrors.titleAr = isEn
            ? 'Please enter a course title (at least 3 characters).'
            : 'يرجى إدخال عنوان الكورس (3 أحرف على الأقل).';
        }
        if (payload.descriptionAr.length < 20) {
          nextErrors.descriptionAr = isEn
            ? 'Please enter a clear course description (at least 20 characters).'
            : 'يرجى إدخال وصف واضح للكورس (20 حرفاً على الأقل).';
        }
        if (!payload.categoryId) {
          nextErrors.categoryId = isEn
            ? 'Please select a course category.'
            : 'يرجى اختيار تصنيف الكورس.';
        }
        if (mode === 'admin' && !instructorId && instructors.length > 0) {
          nextErrors.instructorId = isEn
            ? 'Please select the assigned instructor.'
            : 'يرجى اختيار المدرب المسؤول عن الكورس.';
        }
        if (Object.keys(nextErrors).length > 0) {
          setFieldErrors(nextErrors);
          return null;
        }
        setFieldErrors({});
        setCreatingDraft(true);
        setAutoSaveState('SAVING');
        try {
          const endpoint =
            mode === 'admin' ? '/admin/courses' : '/instructor/courses';
          const created = await apiFetch<any>(endpoint, {
            method: 'POST',
            body: JSON.stringify({
              ...payload,
              instructorId:
                mode === 'admin'
                  ? instructorId || instructors[0]?.id
                  : user?.id,
            }),
          });
          const newId = created.id;
          setCourseId(newId);
          hydratedCourseIdRef.current = newId;
          savedInstructor.current = created.instructorId ?? '';
          setCourse(created);
          dirtyRef.current = false;
          setAutoSaveState('SAVED');
          setLastSavedAt(new Date().toISOString());
          setStep(3);
          onCourseCreated?.(newId);
          if (!opts?.silent) {
            pushToast(
              isEn
                ? 'Course draft created and saved automatically'
                : 'تم إنشاء مسودة الكورس وحفظها تلقائياً',
              'success',
            );
          }
          await loadWizardData(newId);
          return newId;
        } catch (err: any) {
          setAutoSaveState('ERROR');
          if (!opts?.silent) {
            pushToast(
              err?.message ||
                (isEn ? 'Failed to save course draft' : 'تعذر حفظ مسودة الكورس'),
              'error',
            );
          }
          return null;
        } finally {
          setCreatingDraft(false);
        }
      }

      if (savingMetadata.current) return null;
      // Existing course draft -> update metadata
      if (
        payload.titleAr.length < 3 ||
        payload.descriptionAr.length < 20 ||
        course?.draftVersion?.status === 'SUBMITTED_FOR_REVIEW'
      ) {
        return courseId;
      }

      savingMetadata.current = true;
      setAutoSaveState('SAVING');
      try {
        const updated = await apiFetch<any>(`/instructor/courses/${courseId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        if (mode === 'admin') {
          const saved = await apiFetch<{ instructorId: string; internationalPriceCents: number | null }>('/admin/courses/' + courseId + '/international-price', {
            method: 'PATCH',
            body: JSON.stringify({
              internationalPriceCents: payload.internationalPriceCents,
              ...(instructorId && instructorId !== savedInstructor.current ? { instructorId } : {}),
            }),
          });
          if (instructorId && saved.instructorId !== instructorId) {
            throw new Error(isEn ? 'Instructor change was not saved' : 'لم يُحفظ تغيير المدرب. حدّث الصفحة وحاول مرة أخرى.');
          }
          savedInstructor.current = saved.instructorId;
          Object.assign(updated, saved);
        }
        setCourse(updated);
        if (editRevision.current !== revision) {
          setAutoSaveState('IDLE');
          return null;
        }
        dirtyRef.current = false;
        setAutoSaveState('SAVED');
        setLastSavedAt(new Date().toISOString());
        if (!opts?.silent) {
          pushToast(
            isEn ? 'Draft changes saved' : 'تم حفظ التعديلات في المسودة',
            'success',
          );
        }
        return courseId;
      } catch (err: any) {
        setAutoSaveState('ERROR');
        if (!opts?.silent) {
          pushToast(
            err?.message ||
              (isEn ? 'Failed to save draft — please try again' : 'تعذر حفظ المسودة — أعد المحاولة'),
            'error',
          );
        }
        return null;
      } finally {
        savingMetadata.current = false;
      }
    },
    [
      buildMetadataPayload,
      courseId,
      instructorId,
      instructors,
      loadWizardData,
      mode,
      onCourseCreated,
      pushToast,
      storageBackupKey,
      user?.id,
      isEn,
    ],
  );

  // Debounced auto-save when editing an existing course
  useEffect(() => {
    if (!courseId || !dirtyRef.current || autoSaveState === 'SAVING' || autoSaveState === 'ERROR') return;
    const timer = window.setTimeout(() => {
      if (dirtyRef.current) void performServerSave({ silent: true });
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [
    courseId,
    titleAr,
    titleEn,
    subtitleAr,
    descriptionAr,
    categoryId,
    difficulty,
    thumbnailUrl,
    coverFocalX,
    coverFocalY,
    coverFitMode,
    posterUrl,
    introVideoAssetId,
    isFree,
    priceEgp,
    compareAtPriceEgp,
    includedInMembership,
    allowIndividualPurchase,
    certificateMode,
    objectivesText,
    requirementsText,
    performServerSave,
    autoSaveState,
  ]);

  const markDirty = () => {
    editRevision.current++;
    dirtyRef.current = true;
    setAutoSaveState(previous => previous === 'SAVING' ? previous : 'IDLE');
  };

  const handleUploadCoverFile = async (file: File | null) => {
    if (!file) return;
    setCoverUploading(true);
    try {
      const uploaded = await uploadCourseImage(file);
      if (uploaded?.url) {
        setThumbnailUrl(uploaded.url);
        setLastCover(uploaded.url);
        markDirty();
        pushToast(
          isEn ? 'Course cover image uploaded successfully' : 'تم رفع صورة غلاف الكورس بنجاح',
          'success',
        );
      }
    } catch (err: any) {
      pushToast(err?.message || (isEn ? 'Failed to upload cover image' : 'فشل رفع صورة الغلاف'), 'error');
    } finally {
      setCoverUploading(false);
    }
  };

  const draft = course?.draftVersion ?? course?.publishedVersion;
  const sections: any[] = useMemo(() => draft?.sections ?? [], [draft?.sections]);
  const allLessons: any[] = useMemo(
    () => sections.flatMap((s: any) => s.lessons ?? []),
    [sections],
  );

  const destination = sections.find((section) => section.id === activeSectionIdForLesson) ?? sections[0];
  useEffect(() => {
    if (activeSectionIdForLesson && !sections.some((item) => item.id === activeSectionIdForLesson)) {
      setActiveSectionIdForLesson(sections[0]?.id ?? '');
    }
  }, [sections, activeSectionIdForLesson]);

  const handleAddSection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (adding || !newSectionTitle.trim()) return;
    let activeCourseId = courseId;
    if (!activeCourseId) {
      activeCourseId = await performServerSave();
      if (!activeCourseId) return;
    }
    setAdding(true);
    try {
      const updated = await apiFetch<any>(`/instructor/courses/${activeCourseId}/sections`, {
        method: 'POST',
        body: JSON.stringify({
          titleAr: newSectionTitle.trim(),
          sortOrder: sections.length,
        }),
      });
      setCourse(updated);
      const newSecs = updated?.draftVersion?.sections ?? [];
      const latestSec = newSecs[newSecs.length - 1];
      if (latestSec?.id) {
        setActiveSectionIdForLesson(latestSec.id);
      }
      setNewSectionTitle('');
      openComposer('lesson', latestSec?.id);
      pushToast(isEn ? 'Section added successfully' : 'تمت إضافة القسم بنجاح', 'success');
    } catch (err: any) {
      pushToast(err?.message || (isEn ? 'Failed to add section' : 'تعذر إضافة القسم'), 'error');
    } finally {
      setAdding(false);
    }
  };

  const handleCreateInlineQuiz = async () => {
    if (quizCreatingBusy) return;
    if (
      quizTitleAr.trim().length < 2 ||
      quizQuestionTextAr.trim().length < 3 ||
      !quizOptionA.trim() ||
      !quizOptionB.trim()
    ) {
      pushToast(
        isEn
          ? 'Enter the quiz title, question text, and at least two options'
          : 'أدخل عنوان الاختبار ونص السؤال وخيارين على الأقل',
        'error',
      );
      return;
    }
    setQuizCreatingBusy(true);
    try {
      const options = [
        { id: 'a', textAr: quizOptionA.trim() },
        { id: 'b', textAr: quizOptionB.trim() },
        ...(quizOptionC.trim() ? [{ id: 'c', textAr: quizOptionC.trim() }] : []),
      ];
      const safeCorrect = options.some((o) => o.id === quizCorrectOptionId)
        ? quizCorrectOptionId
        : 'a';
      const created = await apiFetch<any>('/instructor/quizzes', {
        method: 'POST',
        body: JSON.stringify({
          titleAr: quizTitleAr.trim(),
          passingScorePercent: Math.min(100, Math.max(1, Number(quizPassingPercent || 70))),
          answerDisclosurePolicy: 'AFTER_PASS_OR_MAX_ATTEMPTS',
          questions: [
            {
              questionTextAr: quizQuestionTextAr.trim(),
              options,
              correctOptionId: safeCorrect,
              points: 1,
              sortOrder: 0,
            },
          ],
        }),
      });
      setQuizzes((prev) => [created, ...prev]);
      if (created?.id) {
        setNewLessonQuizId(created.id);
      }
      setShowInlineQuizCreator(false);
      setQuizTitleAr('');
      setQuizQuestionTextAr('');
      setQuizOptionA('');
      setQuizOptionB('');
      setQuizOptionC('');
      pushToast(
        isEn
          ? 'Assessment quiz created and selected for the lesson'
          : 'تم إنشاء الاختبار التقييمي وتحديده للدرس بنجاح',
        'success',
      );
    } catch (err: any) {
      pushToast(
        err?.message || (isEn ? 'Failed to create assessment quiz' : 'تعذر إنشاء الاختبار التقييمي'),
        'error',
      );
    } finally {
      setQuizCreatingBusy(false);
    }
  };

  const handleAddLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (adding || !newLessonTitle.trim()) return;
    if (newLessonType === 'VIDEO' && !newLessonVideoId) {
      pushToast(isEn ? 'Choose a video first' : 'اختر فيديو من المكتبة أولًا', 'error');
      return;
    }
    if (newLessonType === 'ARTICLE' && !articleText.trim()) {
      pushToast(isEn ? 'Enter the lesson text' : 'اكتب محتوى الدرس أولًا', 'error');
      return;
    }
    if (newLessonType === 'QUIZ' && !newLessonQuizId) {
      pushToast(
        isEn
          ? 'Select an assessment quiz or create a new one first'
          : 'اختر اختباراً تقييمياً أو أنشئ اختباراً جديداً أولاً',
        'error',
      );
      return;
    }
    if (!courseId) return;
    const secId = activeSectionIdForLesson || sections[0]?.id || 'default';
    setAdding(true);

    const selectedVideo = newLessonType === 'VIDEO' && videos.find((v) => v.id === newLessonVideoId);
    const durationSec =
      selectedVideo?.durationSeconds && selectedVideo.durationSeconds > 0
        ? selectedVideo.durationSeconds
        : Math.max(60, Number(newLessonDurationMin || 10) * 60);

    try {
      const updated = await apiFetch<any>(
        `/instructor/courses/${courseId}/sections/${secId}/lessons`,
        {
          method: 'POST',
          body: JSON.stringify({
            titleAr: newLessonTitle.trim(),
            descriptionAr: newLessonType === 'VIDEO' ? videoChapters.trim() || undefined : undefined,
            type: newLessonType,
            articleContentAr: newLessonType === 'ARTICLE' ? articleText.trim() : null,
            durationSeconds: durationSec,
            isFreePreview: isFree ? true : newLessonFreePreview,
            videoAssetId: newLessonType === 'VIDEO' ? (newLessonVideoId || null) : null,
            quizId: newLessonType === 'QUIZ' ? (newLessonQuizId || null) : null,
          }),
        },
      );
      setCourse(updated);
      setNewLessonDurationMin(10);
      setNewLessonTitle('');
      if (newLessonType === 'VIDEO') setVideoChapters('');
      if (newLessonType === 'ARTICLE') setArticleText('');
      setComposer(null);
      if (newLessonType === 'VIDEO') setNewLessonVideoId('');
      if (newLessonType === 'QUIZ') setNewLessonQuizId('');
      setNewLessonFreePreview(false);
      pushToast(
        isEn ? 'Lesson added to section successfully' : 'تمت إضافة الدرس إلى القسم بنجاح',
        'success',
      );
    } catch (err: any) {
      pushToast(err?.message || (isEn ? 'Failed to add lesson' : 'تعذر إضافة الدرس'), 'error');
    } finally {
      setAdding(false);
    }
  };

  // Automatic draft lesson creation when batch video upload finishes processing
  const handleBatchVideoReady = useCallback(
    async (meta: UploadedVideoReadyMeta) => {
      const secId = meta.sectionId || 'default';
      const targetCourseId = courseId || hydratedCourseIdRef.current;
      if (!secId || !targetCourseId) throw new Error('Course unavailable');

      try {
        const updated = await apiFetch<any>(
          `/instructor/courses/${targetCourseId}/sections/${secId}/lessons`,
          {
            method: 'POST',
            body: JSON.stringify({
              uploadJobId: meta.uploadJobId,
              titleAr: meta.titleAr || (isEn ? 'New Video Lesson' : 'درس فيديو جديد'),
              type: 'VIDEO',
              durationSeconds: meta.durationSeconds || 0,
              isFreePreview: isFree ? true : false, // Default locked for paid courses
              videoAssetId: meta.videoAssetId,
            }),
          },
        );
        setCourse(updated);
        const vRes = await apiFetch<any>('/instructor/videos').catch(() => []);
        setVideos(Array.isArray(vRes) ? vRes : vRes?.items ?? []);
        pushToast(
          isEn
            ? `Lesson "${meta.titleAr}" created and linked to the video`
            : `تم إنشاء درس "${meta.titleAr}" وربطه بالفيديو`,
          'success',
        );
      } catch (err: any) {
        pushToast(
          err?.message ||
            (isEn
              ? 'Failed to auto-create lesson after video upload'
              : 'تعذر إنشاء الدرس تلقائياً بعد رفع الفيديو'),
          'error',
        );
        throw err;
      }
    },
    [courseId, isFree, pushToast, isEn, formatNumber],
  );

  const handleToggleLessonFreePreview = async (lesson: any) => {
    if (!courseId) return;
    const nextVal = !lesson.isFreePreview;
    try {
      const updated = await apiFetch<any>(
        `/instructor/courses/${courseId}/lessons/${lesson.id}`,
        {
          method: 'PUT',
          body: JSON.stringify({ isFreePreview: nextVal }),
        },
      );
      setCourse(updated);
      const lessonTitle = pick(lesson, 'title').text || lesson.titleAr;
      pushToast(
        nextVal
          ? isEn
            ? `Lesson "${lessonTitle}" unlocked as a free preview for everyone`
            : `تم فتح الدرس "${lessonTitle}" كمعاينة مجانية للجميع`
          : isEn
          ? `Lesson "${lessonTitle}" locked for subscribers only`
          : `تم قفل الدرس "${lessonTitle}" للمشتركين فقط`,
        'info',
      );
    } catch (err: any) {
      pushToast(
        err?.message ||
          (isEn ? 'Failed to update free preview status' : 'تعذر تحديث حالة المعاينة المجانية'),
        'error',
      );
    }
  };

  const handleBulkPreviewMode = async (
    bulkMode: 'LOCK_ALL' | 'UNLOCK_ALL' | 'UNLOCK_FIRST_LESSON',
  ) => {
    if (!courseId || bulkBusy) return;
    setBulkBusy(true);
    try {
      const updated = await apiFetch<any>(
        `/instructor/courses/${courseId}/lessons/bulk-preview`,
        {
          method: 'PATCH',
          body: JSON.stringify({ mode: bulkMode }),
        },
      );
      setCourse(updated);
      const msg =
        bulkMode === 'LOCK_ALL'
          ? isEn
            ? 'All lessons locked for subscribers only'
            : 'تم قفل جميع الدروس للمشتركين فقط'
          : bulkMode === 'UNLOCK_FIRST_LESSON'
          ? isEn
            ? 'First lesson unlocked as free preview and remaining lessons locked'
            : 'تم فتح أول درس فقط كمعاينة مجانية وقفل باقي الدروس'
          : isEn
          ? 'All lessons unlocked as free preview'
          : 'تم فتح جميع الدروس كمعاينة مجانية';
      pushToast(msg, 'success');
    } catch (err: any) {
      pushToast(
        err?.message ||
          (isEn
            ? 'Failed to apply bulk lesson availability update'
            : 'تعذر تطبيق التعديل الجماعي لإتاحة الدروس'),
        'error',
      );
    } finally {
      setBulkBusy(false);
    }
  };

  const handleMoveLesson = async (
    section: any,
    lessonIndex: number,
    direction: 'UP' | 'DOWN',
  ) => {
    if (!courseId) return;
    const lessonsList = [...(section.lessons ?? [])];
    const targetIndex = direction === 'UP' ? lessonIndex - 1 : lessonIndex + 1;
    if (targetIndex < 0 || targetIndex >= lessonsList.length) return;

    const [moved] = lessonsList.splice(lessonIndex, 1);
    lessonsList.splice(targetIndex, 0, moved);

    try {
      const updated = await apiFetch<any>(
        `/instructor/courses/${courseId}/sections/${section.id}/lessons/reorder`,
        {
          method: 'PUT',
          body: JSON.stringify({ lessonIds: lessonsList.map((l: any) => l.id) }),
        },
      );
      setCourse(updated);
    } catch (err: any) {
      pushToast(
        err?.message || (isEn ? 'Failed to reorder lessons' : 'تعذر إعادة ترتيب الدروس'),
        'error',
      );
    }
  };

  const moveLesson = async (lessonId: string, sectionId: string, beforeId?: string) => {
    setDraggedLesson(null);
    if (!courseId || !sectionId || movingLesson) return;
    if (dirtyRef.current || autoSaveState === 'SAVING' || publishingBusy || adding) {
      pushToast(isEn ? 'Finish saving changes before moving lessons.' : 'انتظر حفظ التعديلات قبل نقل الدرس.', 'info');
      return;
    }
    setMovingLesson(lessonId);
    try {
      const updated = await apiFetch<typeof course>(
        `/instructor/courses/${courseId}/lessons/${lessonId}/move`,
        { method: 'PUT', body: JSON.stringify({ sectionId, beforeId }) },
      );
      setCourse(updated);
      setAttachmentDrawerLesson(null);
      const target = sections.find(s => s.id === sectionId);
      pushToast((isEn ? 'Moved to ' : 'تم نقل الدرس إلى ') + target?.titleAr, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : (isEn ? 'Move failed' : 'تعذر نقل الدرس'), 'error');
    } finally {
      setMovingLesson(null);
    }
  };

  const handleDropLesson = async (section: any, targetLessonId: string) => {
    if (draggedLesson && draggedLesson.sectionId !== section.id) {
      return moveLesson(draggedLesson.lessonId, section.id, targetLessonId);
    }
    if (!courseId || !draggedLesson) {
      setDraggedLesson(null);
      return;
    }
    const lessonsList = [...(section.lessons ?? [])];
    const fromIdx = lessonsList.findIndex((l: any) => l.id === draggedLesson.lessonId);
    const toIdx = lessonsList.findIndex((l: any) => l.id === targetLessonId);
    setDraggedLesson(null);
    if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return;

    const [moved] = lessonsList.splice(fromIdx, 1);
    lessonsList.splice(toIdx, 0, moved);
    try {
      const updated = await apiFetch<any>(
        `/instructor/courses/${courseId}/sections/${section.id}/lessons/reorder`,
        {
          method: 'PUT',
          body: JSON.stringify({ lessonIds: lessonsList.map((l: any) => l.id) }),
        },
      );
      setCourse(updated);
    } catch (err: any) {
      pushToast(
        err?.message || (isEn ? 'Failed to save lesson order' : 'تعذر حفظ ترتيب الدروس'),
        'error',
      );
    }
  };

  const handleDeleteLesson = async (lessonId: string) => {
    if (!courseId) return;
    try {
      const updated = await apiFetch<any>(
        `/instructor/courses/${courseId}/lessons/${lessonId}`,
        { method: 'DELETE' },
      );
      setCourse(updated);
      setAttachmentDrawerLesson(null);
      pushToast(isEn ? 'Lesson deleted' : 'تم حذف الدرس', 'info');
    } catch (err: any) {
      pushToast(err?.message || (isEn ? 'Failed to delete lesson' : 'تعذر حذف الدرس'), 'error');
    }
  };

  const handleDeleteSection = async (sectionId: string, moveTo?: string) => {
    if (!courseId) return;
    try {
      const updated = await apiFetch<any>(
        `/instructor/courses/${courseId}/sections/${sectionId}${moveTo ? `?moveTo=${encodeURIComponent(moveTo)}` : ''}`,
        { method: 'DELETE' },
      );
      setCourse(updated);
      setAttachmentDrawerLesson(null);
      if (!updated.draftVersion?.sections?.some((section: { id: string }) => section.id === activeSectionIdForLesson)) {
        setActiveSectionIdForLesson(updated.draftVersion?.sections?.[0]?.id ?? '');
      }
      pushToast(isEn ? 'Section deleted' : 'تم حذف القسم', 'info');
    } catch (err: any) {
      pushToast(err?.message || (isEn ? 'Failed to delete section' : 'تعذر حذف القسم'), 'error');
    }
  };

  const handleUploadLessonAttachment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!courseId || !attachmentDrawerLesson || !attTitle.trim() || !attFile) return;
    setAttBusy(true);
    try {
      const csrf = await ensureCsrfToken();
      const res = await fetch(
        `${API_BASE_URL}/instructor/lessons/${encodeURIComponent(attachmentDrawerLesson.id)}/attachments`,
        {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': attFile.type || 'application/octet-stream',
            'X-File-Name': encodeURIComponent(attFile.name),
            'X-Title-Ar': encodeURIComponent(attTitle.trim()),
            ...(csrf ? { 'X-CSRF-Token': csrf } : {}),
          },
          body: attFile,
        },
      );
      if (!res.ok) {
        const errBody = await res.json().catch(() => null);
        throw new Error(
          errBody?.message ||
            errBody?.error?.message ||
            (isEn ? 'Failed to upload attachment' : 'تعذر رفع المرفق'),
        );
      }
      setLastAttachment({ id: attachmentDrawerLesson.id, name: attFile.name });
      setAttTitle('');
      setAttFile(null);
      setAttachmentDrawerLesson(null);
      await loadWizardData(courseId);
      pushToast(
        isEn ? 'Attachment uploaded and linked to lesson' : 'تم رفع المرفق وربطه بالدرس',
        'success',
      );
    } catch (err: any) {
      pushToast(
        err?.message || (isEn ? 'Failed to upload attachment' : 'تعذر رفع المرفق'),
        'error',
      );
    } finally {
      setAttBusy(false);
    }
  };

  // Completeness & Missing Requirements Checklist (Section 2)
  const completeness = useMemo(() => {
    const parsedPriceEgp = isFree ? 0 : Math.max(0, Number(priceEgp || 0));
    const videosById: Record<string, { id: string; status: string }> = {};
    for (const v of videos) {
      if (v?.id) {
        videosById[v.id] = { id: v.id, status: v.status || 'READY' };
      }
    }
    for (const sec of sections) {
      for (const l of sec.lessons ?? []) {
        if (l.videoAssetId && !videosById[l.videoAssetId]) {
          videosById[l.videoAssetId] = {
            id: l.videoAssetId,
            status: l.videoAsset?.status || 'READY',
          };
        }
      }
    }

    const res = evaluateCourseWizardCompleteness({
      titleAr,
      descriptionAr,
      thumbnailUrl,
      introVideoId: introVideoAssetId || null,
      isFree,
      priceEgp: parsedPriceEgp,
      allowIndividualPurchase,
      includedInMembership,
      sections: sections.map((sec: any) => ({
        titleAr: sec.titleAr,
        lessons: (sec.lessons ?? []).map((l: any) => ({
          titleAr: l.titleAr,
          type: l.type,
          videoAssetId: l.videoAssetId,
          quizId: l.quizId,
          isFreePreview: Boolean(l.isFreePreview),
          attachments: l.attachments ?? [],
        })),
      })),
      videosById,
    });

    const missingItems = res.issues.map((issue, idx) => ({
      code: `${issue.fieldId}_${idx}`,
      step: issue.step as WizardStepNumber,
      fieldKey: issue.fieldId,
      labelAr: issue.labelAr,
    }));
    const completionPercent = Math.max(
      10,
      Math.min(100, Math.round(((5 - Math.min(4, missingItems.length)) / 5) * 100)),
    );

    return {
      readyToPublish: res.readyToPublish && Boolean(categoryId || categories[0]?.id),
      missingItems,
      completionPercent: res.readyToPublish ? 100 : completionPercent,
      stats: res.stats,
    };
  }, [
    allowIndividualPurchase,
    categories,
    categoryId,
    descriptionAr,
    includedInMembership,
    introVideoAssetId,
    isFree,
    priceEgp,
    sections,
    thumbnailUrl,
    titleAr,
    videos,
  ]);

  const handlePublishOrSubmit = async () => {
    if (publishingBusy || videosPending) return;
    setPublishingBusy(true);
    try {
      const activeId = await performServerSave({ silent: true });
      if (!activeId) {
        setPublishingBusy(false);
        return;
      }

      if (!completeness.readyToPublish) {
        pushToast(
          isEn
            ? 'Please complete the missing requirements shown in the checklist before publishing.'
            : 'يرجى استكمال المتطلبات الناقصة الموضحة في قائمة المراجعة قبل النشر.',
          'error',
        );
        setPublishingBusy(false);
        return;
      }

      if (mode === 'admin') {
        const res = await apiFetch<any>(`/admin/courses/${activeId}/publish`, {
          method: 'POST',
        });
        pushToast(
          isEn
            ? 'Course approved and published directly to the academy!'
            : 'تم اعتماد ونشر الكورس مباشرة في الأكاديمية!',
          'success',
        );
        await loadWizardData(activeId);
        onCoursePublishedOrSubmitted?.(res);
      } else {
        const res = await apiFetch<any>(`/instructor/courses/${activeId}/submit`, {
          method: 'POST',
        });
        pushToast(
          isEn
            ? 'Course submitted to administration for review and approval'
            : 'تم إرسال الكورس إلى الإدارة للمراجعة والاعتماد بنجاح',
          'success',
        );
        await loadWizardData(activeId);
        onCoursePublishedOrSubmitted?.(res);
      }
    } catch (err: any) {
      pushToast(
        err?.message ||
          (isEn ? 'Failed to complete publish or submission' : 'تعذر إتمام عملية النشر أو الإرسال'),
        'error',
      );
    } finally {
      setPublishingBusy(false);
    }
  };

  const handleNextStep = async (targetStep: WizardStepNumber) => {
    if (creatingDraft || autoSaveState === 'SAVING' || adding) return;
    if (courseId && dirtyRef.current && (titleAr.trim().length < 3 || descriptionAr.trim().length < 20)) {
      pushToast(isEn ? 'Enter a title and a description of at least 20 characters.' : 'أكمل العنوان والوصف (20 حرف على الأقل) لحفظ التعديلات.', 'error');
      return;
    }
    if (!courseId || dirtyRef.current) {
      const savedId = await performServerSave();
      if (!savedId) return;
    }
    requestAnimationFrame(() => studio.current?.scrollIntoView({ block: 'start' }));
    setStep(targetStep);
  };

  if (loading) {
    return (
      <Card className="p-8 text-center">
        <Loader2 className="mx-auto h-7 w-7 animate-spin text-indigo-400" />
        <p className="mt-2 text-sm font-semibold text-slate-300">
          {isEn ? 'Loading course editor…' : 'جارٍ تحميل محرر الكورس...'}
        </p>
      </Card>
    );
  }

  const freeLessonsCount = allLessons.filter((l) => isFree || l.isFreePreview).length;
  const lockedLessonsCount = Math.max(0, allLessons.length - freeLessonsCount);

  const panels = [
    { num: 3, title: isEn ? 'Curriculum' : 'المنهج والدروس' },
    { num: 1, title: isEn ? 'Details' : 'بيانات الكورس' },
    { num: 2, title: isEn ? 'Cover & intro' : 'الغلاف والمقدمة' },
    { num: 4, title: isEn ? 'Pricing & publish' : 'السعر والنشر' },
  ] as const;

  return (
    <div ref={studio} className="space-y-5 scroll-mt-24" data-testid="course-wizard-editor">
      {courseId && (
      <Card className="p-4 sm:p-5 border-indigo-500/25">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              {course?.status && (
                <Badge
                  tone={
                    course.status === 'PUBLISHED'
                      ? 'success'
                      : course.status === 'IN_REVIEW' ||
                        course?.draftVersion?.status === 'SUBMITTED_FOR_REVIEW'
                      ? 'warning'
                      : 'neutral'
                  }
                >
                  {course.status === 'PUBLISHED'
                    ? isEn
                      ? 'Published'
                      : 'منشور'
                    : course.status === 'IN_REVIEW' ||
                      course?.draftVersion?.status === 'SUBMITTED_FOR_REVIEW'
                    ? isEn
                      ? 'Under Admin Review'
                      : 'قيد المراجعة الإدارية'
                    : isEn
                    ? 'Draft'
                    : 'مسودة'}
                </Badge>
              )}
              <span className="text-xs font-semibold text-slate-400 tabular-nums">
                {isEn ? 'Completion:' : 'نسبة الاكتمال:'}{' '}
                {formatNumber(completeness.completionPercent)}%
              </span>
            </div>
            <div className="flex items-center gap-1"><h2 className="mt-1 break-words text-lg sm:text-xl font-extrabold text-bosla-ink">
              {titleAr.trim() ||
                (isEn ? 'Create a New Course Step by Step' : 'إنشاء كورس جديد خطوة بخطوة')}
            </h2>
              {courseId && draft && <QuickEdit courseId={courseId} item={draft}
                disabled={autoSaveState === 'SAVING' || dirtyRef.current || adding || publishingBusy}
                onSaved={updated => {setTitleAr(updated.draftVersion.titleAr);setTitleEn(updated.draftVersion.titleEn ?? '');setCourse(updated)}} />}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Reliable Auto-Save Indicator */}
            <div
              data-testid="wizard-autosave-status"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/90 px-3 py-1.5 text-xs font-bold"
            >
              {autoSaveState === 'SAVING' && (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-400" />
                  <span className="text-indigo-300">
                    {isEn ? 'Saving...' : 'جارٍ الحفظ...'}
                  </span>
                </>
              )}
              {autoSaveState === 'SAVED' && (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                  <span className="text-emerald-300">
                    {isEn ? 'Saved' : 'تم الحفظ'}{' '}
                    {lastSavedAt ? `(${formatTime(lastSavedAt)})` : ''}
                  </span>
                </>
              )}
              {autoSaveState === 'ERROR' && (
                <button
                  type="button"
                  onClick={() => void performServerSave()}
                  className="inline-flex items-center gap-1 text-rose-400 hover:underline"
                >
                  <AlertTriangle className="h-3.5 w-3.5" />
                  <span>{isEn ? 'Save failed — Retry' : 'تعذر الحفظ — إعادة المحاولة'}</span>
                </button>
              )}
              {autoSaveState === 'IDLE' && (
                <span className="text-slate-400">
                  {isEn ? 'Auto-save enabled' : 'حفظ تلقائي للمسودة'}
                </span>
              )}
            </div>

            <Button
              type="button"
              variant="secondary"
              size="sm"
              data-testid="wizard-save-draft-btn"
              disabled={creatingDraft || autoSaveState === 'SAVING'}
              onClick={() => void performServerSave()}
            >
              <Save className="h-3.5 w-3.5" />
              {isEn ? 'Save Draft Now' : 'حفظ المسودة الآن'}
            </Button>

            {onClose && (
              <Button type="button" variant="ghost" size="sm" onClick={onClose}>
                {isEn ? 'Close' : 'إغلاق'}
              </Button>
            )}
          </div>
        </div>

        <nav className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label={isEn ? 'Course editor' : 'محرر الكورس'}>
          {panels.map((panel) => (
            <button key={panel.num} type="button" data-testid={`wizard-step-tab-${panel.num}`}
              aria-current={step === panel.num ? 'page' : undefined}
              disabled={adding || autoSaveState === 'SAVING'}
              onClick={() => void handleNextStep(panel.num)}
              className={`min-h-11 rounded-xl px-3 text-sm font-bold transition-colors ${step === panel.num
                ? 'bg-bosla-primary text-bosla-ctaInk' : 'text-bosla-muted hover:bg-bosla-surfaceHover'}`}>
              {panel.title}
            </button>
          ))}
        </nav>
      </Card>
      )}

      {videosPending && (step !== 3 || composer !== 'lesson' || !uploadMode) && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-bosla-line p-3 text-sm text-bosla-ink">
          {isEn ? 'Videos are waiting to upload or process. Finish or cancel them before publishing.' : 'فيه فيديوهات بانتظار الرفع أو التجهيز. كمّل الرفع أو ألغيه قبل النشر.'}
          <Button type="button" variant="outline" size="sm" onClick={async () => {
            await handleNextStep(3);
            setUploadMode(true);
            openComposer('lesson');
          }}>{isEn ? 'View uploads' : 'متابعة الرفع'}</Button>
        </div>
      )}

      {/* STEP 1: Course Info */}
      {step === 1 && (
        <Card className="p-6 space-y-5" data-testid="wizard-step-1-panel">
          <div className="border-b border-slate-800 pb-3">
            <h3 className="text-base font-extrabold text-slate-100">
              {isEn ? 'Course details' : 'بيانات الكورس'}
            </h3>
            <p className="text-xs text-slate-400">
              {isEn
                ? 'Save the basics to start building your curriculum.'
                : 'اكتب العنوان والوصف واختر التصنيف، وبعدها أضف الدروس مباشرة.'}
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Field
                label={isEn ? 'Course Title (Arabic) *' : 'عنوان الكورس بالعربية *'}
                error={fieldErrors.titleAr}
                hint={
                  isEn
                    ? 'Example: Advanced Biosecurity in Commercial Poultry Farms'
                    : 'مثال: الأمن الحيوي المتقدم في مزارع الدواجن التجارية'
                }
              >
                <TextInput
                  id="wizard-field-titleAr"
                  data-testid="wizard-input-title"
                  value={titleAr}
                  onChange={(e) => {
                    setTitleAr(e.target.value);
                    markDirty();
                  }}
                  placeholder={
                    isEn
                      ? 'Enter a clear title describing the course topic...'
                      : 'أدخل عنواناً واضحاً يصف موضوع الكورس...'
                  }
                />
              </Field>
            </div>

            <Field id="wizard-title-en" label={isEn ? 'English course title' : 'اسم الكورس بالإنجليزي'}
              hint={isEn ? 'Used for the English certificate.' : 'هيظهر على النسخة الإنجليزية من شهادة الحضور.'}>
              <TextInput id="wizard-title-en" dir="ltr" maxLength={200} value={titleEn}
                onChange={e=>{setTitleEn(e.target.value);markDirty()}} />
            </Field>

            <Field label={isEn ? 'Category *' : 'التصنيف العلمي *'} error={fieldErrors.categoryId}>
              <SelectInput
                id="wizard-field-categoryId"
                data-testid="wizard-select-category"
                value={categoryId}
                onChange={(e) => {
                  setCategoryId(e.target.value);
                  markDirty();
                }}
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {pick(c, 'name').text || c.nameAr}
                  </option>
                ))}
              </SelectInput>
            </Field>

            <Field label={isEn ? 'Difficulty Level *' : 'المستوى العلمي *'}>
              <SelectInput
                data-testid="wizard-select-difficulty"
                value={difficulty}
                onChange={(e) => {
                  setDifficulty(e.target.value as any);
                  markDirty();
                }}
              >
                <option value="BEGINNER">{isEn ? 'Beginner' : 'مبتدئ'}</option>
                <option value="INTERMEDIATE">{isEn ? 'Intermediate' : 'متوسط'}</option>
                <option value="ADVANCED">{isEn ? 'Advanced' : 'متقدم'}</option>
              </SelectInput>
            </Field>

            {mode === 'admin' && instructors.length > 0 && (
              <div className="sm:col-span-2">
                <Field
                  label={isEn ? 'Assigned Instructor *' : 'المدرب المسؤول عن الكورس *'}
                  error={fieldErrors.instructorId}
                >
                  <SelectInput
                    data-testid="wizard-select-instructor"
                    value={instructorId}
                    onChange={(e) => {
                      setInstructorId(e.target.value);
                      markDirty();
                    }}
                  >
                    {instructorId && !instructors.some(inst => inst.id === instructorId) && (
                      <option value={instructorId}>{course?.instructor?.fullName || (isEn ? 'Current owner' : 'المسؤول الحالي')}</option>
                    )}
                    {instructors.map((inst) => (
                      <option key={inst.id} value={inst.id}>
                        {inst.fullName} (
                        {inst.email ||
                          pick(inst, 'headline').text ||
                          (isEn ? 'Instructor' : 'مدرب')}
                        )
                      </option>
                    ))}
                  </SelectInput>
                  <p className="mt-2 text-xs leading-5 text-bosla-muted">{isEn
                    ? 'Changes who manages the course. Existing custom shares stay in Finance.'
                    : 'يتغير مسؤول الكورس عند الحفظ. النسب المخصصة سابقًا تظل كما هي في المالية.'}</p>
                </Field>
              </div>
            )}

            <div className="sm:col-span-2">
              <Field
                label={isEn ? 'Full Course Description *' : 'الوصف الكامل للكورس *'}
                error={fieldErrors.descriptionAr}
                hint={
                  isEn
                    ? 'Briefly explain what learners will learn and how they will apply it in practice (at least 20 characters).'
                    : 'اشرح بإيجاز ما سيتعلمه الدارس وكيف سيطبقه عملياً (20 حرفاً على الأقل).'
                }
              >
                <TextArea
                  id="wizard-field-descriptionAr"
                  data-testid="wizard-input-description"
                  rows={4}
                  value={descriptionAr}
                  onChange={(e) => {
                    setDescriptionAr(e.target.value);
                    markDirty();
                  }}
                  placeholder={isEn ? 'This course covers...' : 'يتناول هذا الكورس...'}
                />
              </Field>
            </div>
          </div>

          <details className="rounded-2xl border border-slate-800 bg-slate-900/50 p-4">
            <summary className="cursor-pointer text-xs font-extrabold text-indigo-300">
              {isEn
                ? 'Optional Advanced Settings (Subtitle, Custom Slug, Learning Outcomes, Certificate Mode)'
                : 'إعدادات متقدمة اختيارية (العنوان الفرعي، الرابط المخصص، مخرجات التعلم، نظام الشهادة)'}
            </summary>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <Field
                label={
                  isEn
                    ? 'Short Subtitle (Optional)'
                    : 'العنوان الفرعي المختصر (اختياري)'
                }
              >
                <TextInput
                  value={subtitleAr}
                  onChange={(e) => {
                    setSubtitleAr(e.target.value);
                    markDirty();
                  }}
                  placeholder={
                    isEn
                      ? 'A practical guide for engineers and veterinarians'
                      : 'دليل تطبيقي للمهندسين والأطباء البيطريين'
                  }
                />
              </Field>

              <Field
                label={
                  isEn
                    ? 'Custom Slug (Optional — auto-generated if left empty)'
                    : 'الرابط المخصص Slug (اختياري — يُولّد تلقائياً عند تركه فارغاً)'
                }
                hint={
                  isEn
                    ? 'Lowercase English letters, numbers, and hyphens only (e.g. poultry-biosecurity)'
                    : 'أحرف إنجليزية صغيرة وأرقام وشرطات فقط (مثال: poultry-biosecurity)'
                }
              >
                <TextInput
                  data-testid="wizard-input-slug"
                  dir="ltr"
                  value={slug}
                  onChange={(e) => {
                    setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'));
                    markDirty();
                  }}
                  placeholder="auto-generated-slug"
                />
              </Field>

              <div className="sm:col-span-2">
                <Field
                  label={
                    isEn
                      ? 'Certificate Issuance Mode'
                      : 'نظام إصدار الشهادة عند إتمام الكورس'
                  }
                >
                  <SelectInput
                    value={certificateMode}
                    onChange={(e) => {
                      setCertificateMode(e.target.value as any);
                      markDirty();
                    }}
                  >
                    <option value="AUTOMATIC_ON_COMPLETION">
                      {isEn
                        ? 'Automatic completion certificate upon finishing lessons and quizzes'
                        : 'شهادة إتمام تلقائية فور إنهاء الدروس والاختبارات'}
                    </option>
                    <option value="COMPETENCY_REQUEST_REQUIRED">
                      {isEn
                        ? 'Professional competency certificate (requires admin/instructor review and approval)'
                        : 'شهادة كفاءة مهنية (تتطلب مراجعة واعتماد الإدارة/المدرب)'}
                    </option>
                  </SelectInput>
                </Field>
              </div>

              <Field
                label={
                  isEn
                    ? 'Learning Outcomes (one skill per line — optional)'
                    : 'مخرجات التعلم (سطر لكل مهارة يكتسبها الدارس — اختياري)'
                }
              >
                <TextArea
                  rows={3}
                  value={objectivesText}
                  onChange={(e) => {
                    setObjectivesText(e.target.value);
                    markDirty();
                  }}
                  placeholder={
                    isEn
                      ? 'Design a poultry house disinfection plan\nManage field vaccination schedules'
                      : 'تصميم خطة تطهير العنابر\nإدارة التحصينات الميدانية'
                  }
                />
              </Field>

              <Field
                label={
                  isEn
                    ? 'Prerequisites (one requirement per line — optional)'
                    : 'متطلبات سابقة لحضور الكورس (سطر لكل متطلب — اختياري)'
                }
              >
                <TextArea
                  rows={3}
                  value={requirementsText}
                  onChange={(e) => {
                    setRequirementsText(e.target.value);
                    markDirty();
                  }}
                  placeholder={
                    isEn ? 'Fundamentals of animal production' : 'أساسيات الإنتاج الحيواني'
                  }
                />
              </Field>
            </div>
          </details>

          <div className="flex items-center justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="primary"
              data-testid="wizard-create-curriculum"
              disabled={creatingDraft || autoSaveState === 'SAVING'}
              onClick={() => void handleNextStep(3)}
            >
              <span>
                {courseId ? (isEn ? 'Back to curriculum' : 'رجوع للمنهج') : (isEn ? 'Create draft & add lessons' : 'إنشاء المسودة وإضافة الدروس')}
              </span>
              {isEn ? (
                <ChevronRight className="h-4 w-4" />
              ) : (
                <ChevronLeft className="h-4 w-4" />
              )}
            </Button>
          </div>
        </Card>
      )}

      {/* STEP 2: Course Presentation (Cover, Card Thumbnail, Intro Video, Poster) */}
      {step === 2 && (
        <Card className="p-6 space-y-6" data-testid="wizard-step-2-panel">
          <div className="border-b border-slate-800 pb-3">
            <h3 className="text-base font-extrabold text-slate-100">
              {isEn
                ? 'Cover and introduction'
                : 'الغلاف والفيديو التعريفي'}
            </h3>
            <p className="text-xs text-slate-400">
              {isEn
                ? 'Upload your course cover image with a live card preview, and set the course intro video separately from lesson videos.'
                : 'ارفع صورة غلاف الكورس مع معاينة فورية لبطاقة الكورس، وحدد الفيديو التعريفي للكورس بشكل منفصل عن فيديوهات الدروس.'}
            </p>
          </div>

          <div className="grid gap-6 lg:grid-cols-12">
            {/* Cover Image Upload & Controls */}
            <div className="lg:col-span-7 space-y-4">
              <div className="rounded-2xl border border-dashed border-indigo-500/35 bg-slate-900/70 p-5 space-y-3">
                <div className="flex items-center gap-2.5">
                  <ImageIcon className="h-5 w-5 text-indigo-400" />
                  <h4 className="text-sm font-extrabold text-slate-100">
                    {isEn
                      ? 'Course Cover & Card Thumbnail *'
                      : 'صورة غلاف الكورس وصورة البطاقة *'}
                  </h4>
                </div>
                <p className="text-xs text-slate-400">
                  {isEn
                    ? 'Drag and drop an image here or choose an image file (PNG / JPG / WebP — 16:9 ratio recommended).'
                    : 'اسحب الصورة وأفلتها هنا أو اختر ملف صورة (PNG / JPG / WebP — يفضل نسبة 16:9).'}
                </p>

                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-indigo-900 px-3.5 py-2 text-xs font-extrabold text-white hover:bg-indigo-800">
                    <Upload className="h-3.5 w-3.5" />
                    <span>
                      {coverUploading
                        ? isEn
                          ? 'Uploading image...'
                          : 'جارٍ رفع الصورة...'
                        : thumbnailUrl
                        ? isEn
                          ? 'Replace Cover Image'
                          : 'استبدال صورة الغلاف'
                        : isEn
                        ? 'Upload Cover Image'
                        : 'رفع صورة الغلاف من جهازك'}
                    </span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      data-testid="wizard-cover-file-input"
                      disabled={coverUploading}
                      className="hidden"
                      onChange={(e) => void handleUploadCoverFile(e.target.files?.[0] ?? null)}
                    />
                  </label>

                  {lastCover && lastCover === thumbnailUrl && <UploadSuccess />}
                  {thumbnailUrl && (
                    <ConfirmRemoval label={isEn ? 'Remove image' : 'حذف الصورة'}
                      name={isEn ? 'Course cover' : 'صورة غلاف الكورس'}
                      consequence={isEn ? 'Removes the cover from this draft.' : 'ستُزال صورة الغلاف من المسودة.'}
                      onConfirm={() => { setThumbnailUrl(''); markDirty(); }} />
                  )}
                </div>

                <Field
                  label={
                    isEn
                      ? 'Or enter cover image URL directly'
                      : 'أو أدخل رابط صورة الغلاف مباشرة'
                  }
                >
                  <TextInput
                    id="wizard-field-thumbnailUrl"
                    data-testid="wizard-input-thumbnail-url"
                    dir="ltr"
                    value={thumbnailUrl}
                    onChange={(e) => {
                      setThumbnailUrl(e.target.value);
                      markDirty();
                    }}
                    placeholder="/images/brand/course-biosecurity.webp"
                  />
                </Field>

                {thumbnailUrl && (
                  <div className="space-y-3 rounded-xl border border-indigo-500/20 bg-slate-950/60 p-3">
                    <div className="aspect-[16/9] w-full max-w-sm overflow-hidden rounded-lg border border-slate-800 bg-[#0B1440]">
                      <img
                        src={thumbnailUrl}
                        alt={
                          isEn
                            ? 'Course cover focal point preview'
                            : 'معاينة نقطة ارتكاز غلاف الكورس'
                        }
                        style={{ objectPosition: `${coverFocalX}% ${coverFocalY}%` }}
                        className={`h-full w-full ${
                          coverFitMode === 'CONTAIN' ? 'object-contain p-1.5' : 'object-cover'
                        }`}
                      />
                    </div>
                    <div className="grid gap-3 sm:grid-cols-3 text-xs">
                      <label className="space-y-1 text-slate-300">
                        <span>
                          {isEn ? 'Horizontal Focus' : 'الارتكاز الأفقي'} (
                          {formatNumber(coverFocalX)}%)
                        </span>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={coverFocalX}
                          onChange={(e) => {
                            setCoverFocalX(Number(e.target.value));
                            markDirty();
                          }}
                          className="w-full accent-indigo-500"
                        />
                      </label>
                      <label className="space-y-1 text-slate-300">
                        <span>
                          {isEn ? 'Vertical Focus' : 'الارتكاز الرأسي'} (
                          {formatNumber(coverFocalY)}%)
                        </span>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={coverFocalY}
                          onChange={(e) => {
                            setCoverFocalY(Number(e.target.value));
                            markDirty();
                          }}
                          className="w-full accent-indigo-500"
                        />
                      </label>
                      <label className="space-y-1 text-slate-300">
                        <span>{isEn ? 'Card Fit Mode' : 'نمط العرض بالبطاقة'}</span>
                        <SelectInput
                          value={coverFitMode}
                          onChange={(e) => {
                            setCoverFitMode(e.target.value === 'CONTAIN' ? 'CONTAIN' : 'COVER');
                            markDirty();
                          }}
                        >
                          <option value="COVER">
                            {isEn ? 'Fill frame (Smart crop)' : 'ملء الإطار مع القص الذكي'}
                          </option>
                          <option value="CONTAIN">
                            {isEn ? 'Fit full image (No crop)' : 'إظهار الصورة كاملة دون قص'}
                          </option>
                        </SelectInput>
                      </label>
                    </div>
                  </div>
                )}
              </div>

              {/* Separate Intro Video & Custom Poster Section */}
              <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-extrabold text-slate-100">
                      {isEn
                        ? 'Course Intro Video — Optional (Separate from Lessons)'
                        : 'فيديو مقدمة الكورس — اختياري (منفصل عن الدروس)'}
                    </h4>
                    <p className="text-xs text-slate-400">
                      {isEn
                        ? 'Plays once on the student’s first visit inside the learning room before lesson 1 (with Skip & Replay options). Excluded from lesson counts, completion progress, and certificates; protected by course enrollment.'
                        : 'يُعرض للمتدرب المشترك في أول دخول لصفحة التعلم قبل الدرس الأول مع زر تخطي واضح وإمكانية إعادة المشاهدة. لا يُحتسب ضمن الدروس أو التقدم أو الشهادات ولا يُفتح بدون صلاحية الكورس.'}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => setShowIntroUploader((v) => !v)}
                    >
                      <FileVideo className="h-3.5 w-3.5" />
                      {showIntroUploader
                        ? isEn
                          ? 'Hide Intro Uploader'
                          : 'إخفاء رافع الفيديو التعريفي'
                        : introVideoAssetId
                          ? isEn
                            ? 'Upload Replacement Intro Video'
                            : 'رفع فيديو بديل للمقدمة'
                          : isEn
                            ? 'Upload New Intro Video'
                            : 'رفع فيديو مقدمة جديد'}
                    </Button>
                    {introVideoAssetId && (
                      <ConfirmRemoval label={isEn ? 'Remove intro video' : 'إزالة فيديو المقدمة'}
                        name={isEn ? 'Course introduction' : 'الفيديو التعريفي للكورس'}
                        testId="wizard-remove-intro-video-btn"
                        consequence={isEn ? 'Unlinks the video from the draft. The original file is kept.' : 'سيُفصل الفيديو عن المسودة مع الاحتفاظ بالملف الأصلي.'}
                        onConfirm={() => { setIntroVideoAssetId(''); markDirty(); }} />
                    )}
                  </div>
                </div>

                {lastIntro && lastIntro === introVideoAssetId && <UploadSuccess />}
                {showIntroUploader && (
                  <VideoChunkUploader scope={'intro:' + courseId}
                    allowMultiple={false}
                    compact
                    onCompleted={async (vidId) => {
                      const vRes = await apiFetch<any>('/instructor/videos').catch(() => []);
                      setVideos(Array.isArray(vRes) ? vRes : vRes?.items ?? []);
                      if (vidId) {
                        setIntroVideoAssetId(vidId);
                        setLastIntro(vidId);
                        markDirty();
                      }
                      setShowIntroUploader(false);
                    }}
                  />
                )}

                {introPreview?.assetId === introVideoAssetId && (
                  <div className="space-y-2">
                    <Button type="button" variant="ghost" size="sm" onClick={() => setIntroPreview(null)}>
                      {isEn ? 'Close preview' : 'إغلاق المعاينة'}
                    </Button>
                    <BoslaHlsPlayer key={introPreview.assetId} playbackMode="intro" draftPreview startPlaying
                      courseId={introPreview.courseId} lessonId={`intro:${introPreview.courseId}`}
                      videoAssetId={introPreview.assetId} initialVideoStatus="READY" posterUrl={thumbnailUrl} />
                  </div>
                )}

                {introVideoAssetId && (() => {
                  const selIntro = videos.find((v) => v.id === introVideoAssetId) ?? [course?.draftVersion?.introVideo, course?.publishedVersion?.introVideo].find((asset) => asset?.id === introVideoAssetId);
                  if (!selIntro) return null;
                  const tone = selIntro.status === 'READY' ? 'success' : selIntro.status === 'FAILED' ? 'danger' : 'warning';
                  return (
                    <div
                      data-testid="wizard-intro-status-bar"
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-700/70 bg-slate-950/60 px-3.5 py-2.5 text-xs"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={tone}>
                          {selIntro.status === 'READY'
                            ? isEn ? 'Ready for playback' : 'جاهز للتشغيل'
                            : selIntro.status === 'FAILED'
                              ? isEn ? 'Processing failed' : 'فشل تجهيز الفيديو'
                              : isEn ? 'Processing adaptive HLS...' : 'جارٍ تجهيز البث التكيفي...'}
                        </Badge>
                        <span className="font-semibold text-slate-200">
                          {pick(selIntro, 'title').text || selIntro.titleAr}
                        </span>
                      </div>
                      {selIntro.status !== 'READY' && (
                        <Button type="button" size="sm" variant="outline" loading={refreshingIntro}
                          onClick={async () => {
                            setRefreshingIntro(true);
                            try {
                              const response = await apiFetch<any>('/instructor/videos');
                              setVideos(Array.isArray(response) ? response : response?.items ?? []);
                            } catch {
                              pushToast(isEn ? 'Could not refresh video status.' : 'تعذّر تحديث حالة الفيديو.', 'error');
                            } finally {
                              setRefreshingIntro(false);
                            }
                          }}>
                          {isEn ? 'Refresh video status' : 'حدّث حالة الفيديو'}
                        </Button>
                      )}
                      {selIntro.status === 'READY' && (
                        <Button type="button" size="sm" variant="outline" loading={preparingIntro}
                          onClick={async () => {
                            setPreparingIntro(true);
                            try {
                              const savedId = await performServerSave();
                              if (savedId) setIntroPreview({ courseId: savedId, assetId: introVideoAssetId });
                            } finally {
                              setPreparingIntro(false);
                            }
                          }}>
                          {isEn ? 'Save and preview video' : 'احفظ وعاين الفيديو'}
                        </Button>
                      )}
                      {selIntro.processingError && (
                        <span className="text-rose-300 font-medium">{selIntro.processingError}</span>
                      )}
                    </div>
                  );
                })()}

                <div className="grid gap-3 sm:grid-cols-2">
                  <Field
                    label={
                      isEn
                        ? 'Select intro video from ready library'
                        : 'اختر الفيديو التعريفي من مكتبة الفيديوهات الجاهزة'
                    }
                  >
                    <SelectInput
                      data-testid="wizard-select-intro-video"
                      value={introVideoAssetId}
                      onChange={(e) => {
                        setIntroVideoAssetId(e.target.value);
                        markDirty();
                      }}
                    >
                      <option value="">
                        {isEn
                          ? '— No separate intro video —'
                          : '— بدون فيديو تعريفي منفصل —'}
                      </option>
                      {videos.map((v) => (
                        <option key={v.id} value={v.id}>
                          {pick(v, 'title').text || v.titleAr} (
                          {v.status === 'READY'
                            ? isEn
                              ? 'Ready for playback'
                              : 'جاهز للتشغيل'
                            : v.status === 'PROCESSING'
                            ? isEn
                              ? 'Processing'
                              : 'جارٍ التجهيز'
                            : v.status}
                          )
                        </option>
                      ))}
                    </SelectInput>
                  </Field>

                  <Field
                    label={
                      isEn
                        ? 'Intro Video Poster Image (Poster URL — optional)'
                        : 'صورة شاشة البداية للفيديو التعريفي (Poster URL — اختياري)'
                    }
                    hint={
                      isEn
                        ? 'Displayed on the intro video player before clicking play'
                        : 'تظهر على مشغل الفيديو التعريفي قبل الضغط على تشغيل'
                    }
                  >
                    <TextInput
                      dir="ltr"
                      value={posterUrl}
                      onChange={(e) => {
                        setPosterUrl(e.target.value);
                        markDirty();
                      }}
                      placeholder={thumbnailUrl || '/images/brand/course-biosecurity.webp'}
                    />
                  </Field>
                </div>
              </div>
            </div>

            {/* Live Course Card Preview */}
            <div className="lg:col-span-5">
              <div className="rounded-2xl border border-slate-800 bg-slate-950/80 p-4 space-y-3">
                <span className="text-xs font-extrabold text-indigo-300">
                  {isEn ? 'Live Course Card Preview' : 'معاينة بطاقة الكورس في الموقع'}
                </span>
                <div className="bosla-preserve-dark overflow-hidden rounded-2xl border border-indigo-500/20 bg-[#0B1440]">
                  <div className="aspect-video w-full bg-slate-900 overflow-hidden">
                    {thumbnailUrl ? (
                      <img
                        src={thumbnailUrl}
                        alt={
                          titleAr || (isEn ? 'Course cover preview' : 'معاينة غلاف الكورس')
                        }
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-slate-500">
                        <ImageIcon className="h-8 w-8" />
                        <span className="text-xs font-semibold">
                          {isEn
                            ? 'No cover image selected yet'
                            : 'لم يتم اختيار صورة غلاف بعد'}
                        </span>
                      </div>
                    )}
                  </div>
                  <div className="p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <Badge tone="info">
                        {(() => {
                          const cat = categories.find((c) => c.id === categoryId);
                          return (
                            (cat ? pick(cat, 'name').text || cat.nameAr : '') ||
                            (isEn ? 'Course Category' : 'تصنيف الكورس')
                          );
                        })()}
                      </Badge>
                      <span className="text-xs font-bold text-indigo-300">
                        {difficultyLabelAr(difficulty, isEn ? 'en' : 'ar')}
                      </span>
                    </div>
                    <h4 className="text-base font-extrabold text-white line-clamp-2">
                      {titleAr || (isEn ? 'Course title will appear here' : 'عنوان الكورس سيظهر هنا')}
                    </h4>
                    <p className="text-xs text-slate-300 line-clamp-2">
                      {subtitleAr ||
                        descriptionAr ||
                        (isEn
                          ? 'Short course description will appear here for learners...'
                          : 'وصف الكورس المختصر سيظهر هنا للدارسين...')}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => void handleNextStep(1)}
            >
              {isEn ? (
                <ChevronLeft className="h-4 w-4" />
              ) : (
                <ChevronRight className="h-4 w-4" />
              )}
              <span>{isEn ? 'Course details' : 'بيانات الكورس'}</span>
            </Button>
            <Button
              type="button"
              variant="primary"
              data-testid="wizard-next-to-step-3"
              onClick={() => void handleNextStep(3)}
            >
              <span>
                {isEn
                  ? 'Back to curriculum'
                  : 'رجوع للمنهج'}
              </span>
              {isEn ? (
                <ChevronRight className="h-4 w-4" />
              ) : (
                <ChevronLeft className="h-4 w-4" />
              )}
            </Button>
          </div>
        </Card>
      )}

      {courseId && (
        <div hidden={step !== 3} className="space-y-5" data-testid="wizard-step-3-panel">
          <Card className="space-y-5 p-4 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-bosla-ink">{isEn ? 'Curriculum' : 'منهج الكورس'}</h3>
                <p className="text-sm text-bosla-muted">
                  {isEn ? 'Sections' : 'الأقسام'} {formatNumber(sections.length)} · {isEn ? 'Lessons' : 'الدروس'} {formatNumber(allLessons.length)}
                  {allLessons.some(lesson => lesson.durationSeconds > 0) && (
                    <> · {formatNumber(Math.ceil(allLessons.reduce((total, lesson) => total + (lesson.durationSeconds || 0), 0) / 60))} {isEn ? 'min' : 'دقيقة'}</>
                  )}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" variant="outline" onClick={() => openComposer('section')}>
                  <Layers className="h-4 w-4" />{isEn ? 'New section' : 'قسم جديد'}
                </Button>
                <Button type="button" size="sm" variant="primary" data-testid="open-lesson-composer" onClick={() => openComposer('lesson')}>
                  <Plus className="h-4 w-4" />{isEn ? 'Add lesson' : 'إضافة درس'}
                </Button>
              </div>
            </div>

            <div ref={composerRef} hidden={!composer} className="scroll-mt-24 space-y-4 rounded-2xl border border-bosla-line bg-bosla-surface p-4">
              <div className="flex items-center justify-between gap-2">
                <h4 className="font-bold text-bosla-ink">{composer === 'section' ? (isEn ? 'New section' : 'قسم جديد') : (isEn ? 'New lesson' : 'درس جديد')}</h4>
                <Button type="button" size="sm" variant="ghost" onClick={() => setComposer(null)}>{isEn ? 'Close' : 'إغلاق'}</Button>
              </div>
              {composer === 'section' && (
              <form onSubmit={handleAddSection} className="space-y-3">
                <Field label={isEn ? 'Section Title (Arabic)' : 'عنوان القسم بالعربية'}>
                  <TextInput
                    data-testid="wizard-new-section-title"
                    value={newSectionTitle}
                    onChange={(e) => setNewSectionTitle(e.target.value)}
                    placeholder={
                      isEn
                        ? 'e.g. Module 1 — Diagnostic Fundamentals'
                        : 'مثال: المحور الأول — أساسيات التشخيص'
                    }
                  />
                </Field>
                <Button
                  type="submit"
                  variant="secondary"
                  size="sm"
                  data-testid="wizard-add-section-btn" disabled={adding || !newSectionTitle.trim()}
                >
                  <Plus className="h-3.5 w-3.5" />
                  {isEn ? 'Add Section' : 'إضافة القسم'}
                </Button>
              </form>
              )}
              <div hidden={composer !== 'lesson'} className="space-y-4">
                  {sections.length > 0 && (
                    <Field label={isEn ? 'Section' : 'القسم'}>
                      <SelectInput
                        value={activeSectionIdForLesson || sections[0]?.id || ''}
                        onChange={(e) => setActiveSectionIdForLesson(e.target.value)}
                      >
                        {sections.map((s: any, idx: number) => (
                          <option key={s.id} value={s.id}>
                            {formatNumber(idx + 1)}. {pick(s, 'title').text || s.titleAr}
                          </option>
                        ))}
                      </SelectInput>
                    </Field>
                  )}

                  <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
                    {([
                      ['UPLOAD', isEn ? 'Upload videos' : 'رفع فيديوهات'],
                      ['VIDEO', isEn ? 'Video library' : 'مكتبة الفيديو'],
                      ['ARTICLE', isEn ? 'Reading' : 'درس نصي'],
                      ['QUIZ', isEn ? 'Quiz' : 'اختبار'],
                    ] as const).map(([kind, label]) => (
                      <button key={kind} type="button" data-testid={`lesson-kind-${kind}`}
                        aria-pressed={uploadMode ? kind === 'UPLOAD' : kind === newLessonType}
                        onClick={() => {
                          setUploadMode(kind === 'UPLOAD');
                          setNewLessonType(kind === 'UPLOAD' ? 'VIDEO' : kind);
                          if (kind === 'QUIZ' && !quizzes.length) setShowInlineQuizCreator(true);
                        }}
                        className="min-h-11 rounded-lg border border-bosla-line px-2 text-sm font-semibold text-bosla-ink aria-pressed:border-bosla-primary aria-pressed:bg-bosla-primary aria-pressed:text-bosla-ctaInk">
                        {label}
                      </button>
                    ))}
                  </div>
                  <div hidden={!uploadMode} className="space-y-2">
                    <p className="text-sm text-bosla-muted">{isEn ? 'Each video becomes a lesson when ready. Uploads resume after refresh.' : 'كل فيديو هيبقى درس تلقائيًا لما يجهز. الرفع بيكمل بعد تحديث الصفحة.'}</p>
                    <p className="mb-3 text-sm leading-relaxed text-bosla-muted">
                      {isEn ? 'Choose several videos at once. Drag lessons within this section or use the arrows to reorder them.' : 'تقدر تختار أكتر من فيديو مرة واحدة. لترتيب الدروس داخل القسم، اسحب الدرس أو استخدم الأسهم.'}
                    </p>
                    <VideoChunkUploader key={courseId} scope={'course:' + courseId} allowMultiple compact onQueueBusy={setUploadBusy}
                      destinations={sections.map(section => ({ id: section.id, name: pick(section, 'title').text || section.titleAr }))}
                      destination={{ id: destination?.id ?? 'default', name: destination?.titleAr || (isEn ? 'First section' : 'القسم الأول') }}
                      onBatchItemReady={(meta) => {
                        setLinkingCount((count) => count + 1);
                        const linked = videoQueue.current.then(() => handleBatchVideoReady(meta))
                          .finally(() => setLinkingCount((count) => count - 1));
                        videoQueue.current = linked.catch(() => {});
                        return linked;
                      }} />
                  </div>
                  {!uploadMode && (
                  <form onSubmit={handleAddLesson} className="space-y-4">
                  <div className="grid gap-3 sm:grid-cols-3">
                  <div className="sm:col-span-3">
                    <Field label={isEn ? 'Lesson Title (Arabic) *' : 'عنوان الدرس بالعربية *'}>
                      <TextInput
                        data-testid="wizard-new-lesson-title"
                        value={newLessonTitle}
                        onChange={(e) => setNewLessonTitle(e.target.value)}
                        placeholder={
                          isEn
                            ? 'e.g. Day-Old Chick Receiving Protocol'
                            : 'مثال: بروتوكول استقبال الكتاكيت في اليوم الأول'
                        }
                      />
                    </Field>
                  </div>

                  {newLessonType === 'ARTICLE' && (
                    <div className="sm:col-span-3">
                      <Field label={isEn ? 'Lesson content' : 'محتوى الدرس'}>
                        <TextArea data-testid="lesson-article-content" rows={7} required value={articleText} onChange={(event) => setArticleText(event.target.value)} />
                      </Field>
                    </div>
                  )}
                  {newLessonType === 'VIDEO' && (
                    <label className="block space-y-2 text-sm text-bosla-ink">
                      <span>{isEn ? 'Video chapters, one per line. Use 00:45 End intro to enable skipping.' : 'اكتب توقيت وعنوان كل فصل في سطر. لتفعيل تخطي المقدمة اكتب مثلًا 00:45 نهاية المقدمة'}</span>
                      <textarea rows={3} maxLength={1500} dir="auto" value={videoChapters}
                        onChange={event => setVideoChapters(event.target.value)}
                        placeholder={isEn ? '00:00 Introduction\n02:30 Example' : '00:00 المقدمة\n02:30 مثال عملي'}
                        className="w-full rounded-xl border border-bosla-line bg-bosla-deep p-3" />
                    </label>
                  )}
                  {newLessonType === 'VIDEO' && (
                    <Field label={isEn ? 'Link to Library Video' : 'ربط بفيديو من المكتبة'}>
                      <SelectInput
                        data-testid="wizard-new-lesson-video"
                        value={newLessonVideoId}
                        onChange={(event) => {
                          const video = videos.find((item) => item.id === event.target.value);
                          setNewLessonVideoId(event.target.value);
                          if (!newLessonTitle.trim() || newLessonTitle === videos.find((item) => item.id === newLessonVideoId)?.titleAr) {
                            setNewLessonTitle(video?.titleAr ?? '');
                          }
                          if (video?.durationSeconds) setNewLessonDurationMin(Math.ceil(video.durationSeconds / 60));
                        }}
                      >
                        <option value="">
                          {isEn
                            ? 'Choose a video'
                            : 'اختر فيديو من المكتبة'}
                        </option>
                        {videos.map((v) => (
                          <option key={v.id} value={v.id}>
                            {pick(v, 'title').text || v.titleAr} (
                            {v.status === 'READY'
                              ? isEn
                                ? 'Ready for playback'
                                : 'جاهز للتشغيل'
                              : isEn
                              ? 'Processing'
                              : 'جارٍ التجهيز'}
                            )
                          </option>
                        ))}
                      </SelectInput>
                    </Field>
                  )}

                  {newLessonType === 'QUIZ' && (
                    <div className="sm:col-span-2 space-y-2">
                      <Field
                        label={
                          isEn ? 'Select Assessment Quiz *' : 'اختر الاختبار التقييمي *'
                        }
                      >
                        <div className="flex flex-wrap gap-2">
                          <select
                            data-testid="wizard-new-lesson-quiz"
                            value={newLessonQuizId}
                            onChange={(e) => setNewLessonQuizId(e.target.value)}
                            className={`${selectClassName} flex-1 min-w-[200px]`}
                          >
                            <option value="">
                              {isEn ? '— Select a quiz —' : '— اختر اختباراً —'}
                            </option>
                            {quizzes.map((q) => (
                              <option key={q.id} value={q.id}>
                                {pick(q, 'title').text || q.titleAr} (
                                {formatNumber(q.passingScorePercent)}%)
                              </option>
                            ))}
                          </select>
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            data-testid="wizard-open-quiz-creator-btn"
                            onClick={() => setShowInlineQuizCreator((v) => !v)}
                          >
                            <Plus className="h-3.5 w-3.5" />
                            {showInlineQuizCreator
                              ? isEn
                                ? 'Close Quiz Builder'
                                : 'إغلاق منشئ الاختبار'
                              : isEn
                              ? 'Create New Quiz'
                              : 'إنشاء اختبار جديد'}
                          </Button>
                        </div>
                      </Field>
                    </div>
                  )}

                  <Field
                    label={
                      isEn ? 'Estimated Duration (Minutes)' : 'المدة التقديرية (دقائق)'
                    }
                  >
                    <TextInput
                      type="number"
                      min={1}
                      value={newLessonDurationMin}
                      onChange={(e) => setNewLessonDurationMin(Number(e.target.value))}
                    />
                  </Field>
                </div>

                {newLessonType === 'QUIZ' && showInlineQuizCreator && (
                  <div
                    data-testid="wizard-inline-quiz-creator"
                    className="rounded-xl border border-indigo-500/30 bg-slate-950/80 p-3.5 space-y-3"
                  >
                    <p className="text-xs font-extrabold text-indigo-300">
                      {isEn
                        ? 'Quick Assessment Quiz Builder'
                        : 'إنشاء اختبار تقييمي سريع للدرس'}
                    </p>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div className="sm:col-span-2">
                        <Field label={isEn ? 'Quiz Title *' : 'عنوان الاختبار *'}>
                          <TextInput
                            data-testid="wizard-quiz-title"
                            value={quizTitleAr}
                            onChange={(e) => setQuizTitleAr(e.target.value)}
                            placeholder={
                              isEn ? 'End-of-course assessment' : 'اختبار نهاية الكورس'
                            }
                          />
                        </Field>
                      </div>
                      <Field label={isEn ? 'Passing Score (%)' : 'نسبة النجاح (%)'}>
                        <TextInput
                          type="number"
                          min={1}
                          max={100}
                          data-testid="wizard-quiz-pass-percent"
                          value={quizPassingPercent}
                          onChange={(e) => setQuizPassingPercent(e.target.value)}
                        />
                      </Field>
                    </div>
                    <Field label={isEn ? 'First Question Text *' : 'نص السؤال الأول *'}>
                      <TextInput
                        data-testid="wizard-quiz-question"
                        value={quizQuestionTextAr}
                        onChange={(e) => setQuizQuestionTextAr(e.target.value)}
                        placeholder={
                          isEn ? 'Enter the question text...' : 'أدخل نص السؤال...'
                        }
                      />
                    </Field>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <Field label={isEn ? 'Option A *' : 'الخيار أ (a) *'}>
                        <TextInput
                          data-testid="wizard-quiz-opt-a"
                          value={quizOptionA}
                          onChange={(e) => setQuizOptionA(e.target.value)}
                          placeholder={isEn ? 'Answer A' : 'الإجابة أ'}
                        />
                      </Field>
                      <Field label={isEn ? 'Option B *' : 'الخيار ب (b) *'}>
                        <TextInput
                          data-testid="wizard-quiz-opt-b"
                          value={quizOptionB}
                          onChange={(e) => setQuizOptionB(e.target.value)}
                          placeholder={isEn ? 'Answer B' : 'الإجابة ب'}
                        />
                      </Field>
                      <Field label={isEn ? 'Correct Answer' : 'الإجابة الصحيحة'}>
                        <SelectInput
                          data-testid="wizard-quiz-correct"
                          value={quizCorrectOptionId}
                          onChange={(e) =>
                            setQuizCorrectOptionId(e.target.value as 'a' | 'b' | 'c')
                          }
                        >
                          <option value="a">{isEn ? 'Option A' : 'الخيار أ'}</option>
                          <option value="b">{isEn ? 'Option B' : 'الخيار ب'}</option>
                          {quizOptionC.trim() && (
                            <option value="c">{isEn ? 'Option C' : 'الخيار ج'}</option>
                          )}
                        </SelectInput>
                      </Field>
                    </div>
                    <div className="flex justify-end">
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        data-testid="wizard-quiz-save-btn"
                        disabled={quizCreatingBusy}
                        onClick={() => void handleCreateInlineQuiz()}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {quizCreatingBusy
                          ? isEn
                            ? 'Saving...'
                            : 'جارٍ الحفظ...'
                          : isEn
                          ? 'Save & Link Quiz'
                          : 'حفظ الاختبار وربطه'}
                      </Button>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-bold text-slate-200">
                    <input
                      type="checkbox"
                      data-testid="wizard-new-lesson-free-preview"
                      checked={isFree ? true : newLessonFreePreview}
                      disabled={isFree}
                      onChange={(e) => setNewLessonFreePreview(e.target.checked)}
                      className="h-4 w-4 rounded accent-indigo-600"
                    />
                    <span>
                      {isEn
                        ? 'Free preview — open to everyone (Default: locked for subscribers only)'
                        : 'معاينة مجانية — متاحة للجميع (الافتراضي: مقفل للمشتركين فقط)'}
                    </span>
                  </label>

                  <Button
                    type="submit"
                    variant="primary"
                    size="sm"
                    data-testid="wizard-add-lesson-btn"
                    disabled={adding || !newLessonTitle.trim()} loading={adding}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {isEn ? 'Add Lesson to Curriculum' : 'إضافة الدرس إلى المنهج'}
                  </Button>
                </div>
              </form>
                  )}
              </div>
            </div>

            {/* Bulk Free-Preview Availability Action Bar (Section 3) */}
            {allLessons.length > 0 && (
              <details>
                <summary className="cursor-pointer py-2 text-sm font-semibold text-bosla-muted">{isEn ? 'Manage free previews' : 'إعدادات المعاينة المجانية'}</summary>
              <div
                data-testid="bulk-lesson-availability-bar"
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-bosla-line bg-[var(--bosla-brand-soft)] px-4 py-3"
              >
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-extrabold text-[var(--bosla-accent)]">
                    {isEn ? 'Visitor Lesson Access:' : 'إتاحة الدروس للزوار:'}
                  </span>
                  <Badge tone="success">
                    {formatNumber(freeLessonsCount)}{' '}
                    {isEn ? 'free preview' : 'معاينة مجانية'}
                  </Badge>
                  <Badge tone="warning">
                    {formatNumber(lockedLessonsCount)}{' '}
                    {isEn ? 'locked for subscribers' : 'مقفل للمشتركين'}
                  </Badge>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    data-testid="bulk-unlock-first-btn"
                    disabled={bulkBusy}
                    onClick={() => void handleBulkPreviewMode('UNLOCK_FIRST_LESSON')}
                  >
                    <Unlock className="h-3.5 w-3.5 text-emerald-400" />
                    {isEn
                      ? 'Unlock First Lesson Only as Preview'
                      : 'فتح أول درس فقط كمعاينة مجانية'}
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    data-testid="bulk-lock-all-btn"
                    disabled={bulkBusy}
                    onClick={() => void handleBulkPreviewMode('LOCK_ALL')}
                  >
                    <Lock className="h-3.5 w-3.5 text-amber-400" />
                    {isEn ? 'Lock All Lessons' : 'قفل جميع الدروس'}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    data-testid="bulk-unlock-all-btn"
                    disabled={bulkBusy}
                    onClick={() => void handleBulkPreviewMode('UNLOCK_ALL')}
                  >
                    {isEn ? 'Unlock All as Preview' : 'فتح الكل كمعاينة'}
                  </Button>
                </div>
              </div>
              </details>
            )}

            {sections.length > 1 && <p className="text-sm leading-6 text-bosla-muted">
              {isEn ? 'Drag between sections or use Move to section. Move lessons before deleting a section.'
                : 'اسحب الدرس إلى قسم آخر أو اختر «نقل إلى قسم» لإضافته في نهاية القسم. انقل الدروس التي تريد الاحتفاظ بها قبل حذف القسم.'}
            </p>}
            {/* Sections & Lessons Tree */}
            <div className="space-y-4">
              {sections.length === 0 ? (
                <AlertBanner tone="info">
                  {isEn
                    ? 'Start with a lesson. We’ll create the first section for you.'
                    : 'ابدأ بإضافة درس، وأول قسم هيتعمل تلقائيًا.'}
                </AlertBanner>
              ) : (
                sections.map((sec: any, sIdx: number) => (
                  <div
                    key={sec.id}
                    data-testid={`curriculum-section-${sec.id}`}
                    onDragOver={event => { if (draggedLesson) event.preventDefault(); }}
                    onDrop={event => {
                      if (!draggedLesson || draggedLesson.sectionId === sec.id) return;
                      event.preventDefault();
                      void moveLesson(draggedLesson.lessonId, sec.id);
                    }}
                    className="min-w-0 rounded-2xl border border-bosla-line bg-[var(--bosla-surface-raised)] p-3 sm:p-4 space-y-3"
                    style={draggedLesson && draggedLesson.sectionId !== sec.id ? { outline: '2px dashed currentColor' } : undefined}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-bosla-line pb-2.5">
                      <div className="flex items-center gap-2">
                        <Layers className="h-4 w-4 text-indigo-400" />
                        <h4 className="text-sm font-extrabold text-slate-100 tabular-nums">
                          {isEn ? 'Section' : 'القسم'} {formatNumber(sIdx + 1)}:{' '}
                          {pick(sec, 'title').text || sec.titleAr}
                        </h4>
                        <Badge tone="neutral">
                          {formatNumber((sec.lessons ?? []).length)}{' '}
                          {isEn ? 'lessons' : 'دروس'}
                        </Badge>
                      </div>
                      <div className="flex flex-wrap gap-2">
                      <Button type="button" variant="outline" size="sm" onClick={() => openComposer('lesson', sec.id)}>
                        <Plus className="h-4 w-4" />{isEn ? 'Add lesson here' : 'أضف درس هنا'}
                      </Button>
                      <ConfirmRemoval label={isEn ? 'Delete section' : 'حذف القسم'}
                        name={pick(sec, 'title').text || sec.titleAr}
                        disabled={autoSaveState === 'SAVING'}
                        consequence={isEn
                          ? `Removes this section and its lessons (${sec.lessons?.length ?? 0}) from the draft. Published content stays unchanged until you publish again.`
                          : `سيُحذف القسم وكل دروسه (${formatNumber(sec.lessons?.length ?? 0)}) من المسودة. لن تتغير النسخة المنشورة حتى إعادة النشر.`}
                        destinations={sec.lessons?.length ? sections.filter(s => s.id !== sec.id).map(s => ({
                          id: s.id, name: pick(s, 'title').text || s.titleAr,
                        })) : undefined}
                        onMoveAndRemove={target => handleDeleteSection(sec.id, target)}
                        onConfirm={() => handleDeleteSection(sec.id)} />
                      </div>
                    </div>

                    <div className="space-y-2">
                      {(sec.lessons ?? []).map((lesson: any, lIdx: number) => {
                        const matchedVid =
                          videos.find((v) => v.id === lesson.videoAssetId) ??
                          lesson.videoAsset;
                        const vidStatus =
                          matchedVid?.status ?? (lesson.videoAssetId ? 'READY' : null);
                        const isLessonFree = isFree || Boolean(lesson.isFreePreview);

                        return (
                          <div
                            key={lesson.id}
                            draggable
                            onDragStart={event => {
                              if (event.currentTarget.querySelector('button[aria-expanded="true"]')) {
                                event.preventDefault();
                                return;
                              }
                              setDraggedLesson({ sectionId: sec.id, lessonId: lesson.id });
                            }}
                            onDragOver={(e) => e.preventDefault()}
                            onDragEnd={() => setDraggedLesson(null)}
                            onDrop={event => { event.preventDefault(); event.stopPropagation(); void handleDropLesson(sec, lesson.id); }}
                            data-testid={`wizard-lesson-row-${lesson.id}`}
                            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-bosla-line bg-bosla-surface px-3.5 py-2.5 text-xs transition-colors hover:border-bosla-controlBorder"
                          >
                            <div className="flex flex-1 basis-[calc(100%-3.5rem)] items-center gap-2.5 min-w-0 md:basis-0">
                              {/* Keyboard & Mobile Accessible Up/Down Reorder Controls */}
                              <div className="flex flex-col gap-0.5">
                                <button
                                  type="button"
                                  aria-label={
                                    isEn ? 'Move lesson up' : 'تحريك الدرس لأعلى'
                                  }
                                  disabled={lIdx === 0}
                                  onClick={() => void handleMoveLesson(sec, lIdx, 'UP')}
                                  className="grid h-11 w-11 place-items-center rounded bg-bosla-surface text-bosla-ink hover:bg-bosla-surfaceHover disabled:opacity-30"
                                >
                                  <ArrowUp className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  aria-label={
                                    isEn ? 'Move lesson down' : 'تحريك الدرس لأسفل'
                                  }
                                  disabled={lIdx === (sec.lessons ?? []).length - 1}
                                  onClick={() => void handleMoveLesson(sec, lIdx, 'DOWN')}
                                  className="grid h-11 w-11 place-items-center rounded bg-bosla-surface text-bosla-ink hover:bg-bosla-surfaceHover disabled:opacity-30"
                                >
                                  <ArrowDown className="h-3 w-3" />
                                </button>
                              </div>

                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="break-words text-sm font-bold text-bosla-ink tabular-nums">
                                    {formatNumber(lIdx + 1)}.{' '}
                                    {pick(lesson, 'title').text || lesson.titleAr}
                                  </span>
                                  <Badge tone="info">
                                    {isEn
                                      ? lesson.type === 'VIDEO'
                                        ? 'Video'
                                        : lesson.type === 'ARTICLE'
                                        ? 'Article'
                                        : lesson.type === 'QUIZ'
                                        ? 'Quiz'
                                        : lesson.type
                                      : lesson.type === 'VIDEO' ? 'فيديو' : lesson.type === 'ARTICLE' ? 'درس نصي' : lesson.type === 'QUIZ' ? 'اختبار' : lesson.type}
                                  </Badge>
                                  {lesson.durationSeconds > 0 && (
                                    <span className="inline-flex items-center gap-1 text-[11px] text-slate-400 tabular-nums">
                                      <Clock className="h-3 w-3" />
                                      {formatNumber(
                                        Math.max(1, Math.round(lesson.durationSeconds / 60)),
                                      )}{' '}
                                      {isEn ? 'min' : 'دقيقة'}
                                    </span>
                                  )}
                                  {/* Video Readiness Status Badge */}
                                  {lesson.type === 'VIDEO' && (
                                    <>
                                      {!lesson.videoAssetId ? (
                                        <Badge tone="danger">
                                          {isEn ? 'No video uploaded' : 'بدون فيديو مرفوع'}
                                        </Badge>
                                      ) : vidStatus === 'READY' ? (
                                        <Badge tone="success">
                                          {isEn
                                            ? 'Video ready for playback'
                                            : 'الفيديو جاهز للتشغيل'}
                                        </Badge>
                                      ) : vidStatus === 'FAILED' ? (
                                        <Badge tone="danger">
                                          {isEn
                                            ? 'Video processing failed'
                                            : 'تعذر تجهيز الفيديو'}
                                        </Badge>
                                      ) : (
                                        <Badge tone="warning">
                                          {isEn
                                            ? 'Uploaded — Processing'
                                            : 'اكتمل الرفع — جارٍ التجهيز'}
                                        </Badge>
                                      )}
                                    </>
                                  )}
                                </div>
                              </div>
                            </div>

                            {sections.length > 1 && draft?.status !== 'SUBMITTED_FOR_REVIEW' && (
                              <select
                                className="min-h-10 max-w-full rounded-lg border border-bosla-line bg-bosla-surface px-2 text-xs font-bold text-bosla-ink sm:max-w-44"
                                data-testid={`move-lesson-${lesson.id}`}
                                aria-label={(isEn ? 'Move lesson ' : 'نقل درس ') + lesson.titleAr}
                                value=""
                                disabled={!!movingLesson || adding || publishingBusy || autoSaveState === 'SAVING'}
                                onChange={e => void moveLesson(lesson.id, e.target.value)}
                              >
                                <option value="" disabled>{movingLesson === lesson.id ? (isEn ? 'Moving…' : 'جارٍ النقل…') : (isEn ? 'Move to section…' : 'نقل إلى قسم…')}</option>
                                {sections.filter(s => s.id !== sec.id).map(s => (
                                  <option key={s.id} value={s.id}>{pick(s, 'title').text || s.titleAr}</option>
                                ))}
                              </select>
                            )}
                            {courseId && draft?.status !== 'SUBMITTED_FOR_REVIEW' &&
                              <QuickEdit courseId={courseId} lessonId={lesson.id} item={lesson}
                                disabled={autoSaveState === 'SAVING' || dirtyRef.current || adding || publishingBusy}
                                videos={videos} quizzes={quizzes} freeCourse={isFree}
                                onUploaded={asset => setVideos(prev => [asset, ...prev.filter(v => v.id !== asset.id)])}
                                onAttachments={updated => setAttachmentDrawerLesson(updated ?? lesson)}
                                onSaved={setCourse} />
                            }
                            {lastAttachment?.id === lesson.id && lastAttachment && <UploadSuccess name={lastAttachment.name} />}
                            {/* Free Preview vs Locked Toggle + Attachments + Delete */}
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                data-testid={`lesson-free-preview-toggle-${lesson.id}`}
                                onClick={() => void handleToggleLessonFreePreview(lesson)}
                                disabled={isFree}
                                className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-extrabold transition-colors ${
                                  isLessonFree
                                    ? 'border-emerald-500/40 bg-emerald-950/60 text-emerald-300 hover:bg-emerald-900/60'
                                    : 'border-amber-500/35 bg-amber-950/40 text-amber-300 hover:bg-amber-900/50'
                                }`}
                              >
                                {isLessonFree ? (
                                  <>
                                    <Unlock className="h-3.5 w-3.5" />
                                    <span>
                                      {isEn
                                        ? 'Free preview — open to everyone'
                                        : 'معاينة مجانية — متاحة للجميع'}
                                    </span>
                                  </>
                                ) : (
                                  <>
                                    <Lock className="h-3.5 w-3.5" />
                                    <span>
                                      {isEn
                                        ? 'Locked — subscribers only'
                                        : 'مقفل — للمشتركين فقط'}
                                    </span>
                                  </>
                                )}
                              </button>

                              <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                onClick={() => setAttachmentDrawerLesson(lesson)}
                              >
                                <FileDown className="h-3.5 w-3.5" />
                                {isEn ? 'Attachments' : 'المرفقات'} (
                                {formatNumber(lesson.attachments?.length ?? 0)})
                              </Button>

                              <button type="button" disabled={adding || videosPending || autoSaveState === 'SAVING'}
                                className="min-h-11 px-2 text-sm font-bold text-bosla-tealText disabled:opacity-60"
                                onClick={async () => {
                                  if (!courseId || !window.confirm(isEn ? 'Copy this lesson without its attachments?' : 'نسخ الدرس في نفس القسم من غير المرفقات؟')) return;
                                  setAdding(true);
                                  try {
                                    const result = await apiFetch(`/instructor/courses/${courseId}/sections/${sec.id}/lessons`, {
                                      method: 'POST', body: JSON.stringify({
                                        titleAr: ('نسخة من ' + lesson.titleAr).slice(0, 150),
                                        titleEn: lesson.titleEn, descriptionAr: lesson.descriptionAr,
                                        descriptionEn: lesson.descriptionEn, type: lesson.type,
                                        articleContentAr: lesson.articleContentAr, articleContentEn: lesson.articleContentEn,
                                        durationSeconds: lesson.durationSeconds, isFreePreview: lesson.isFreePreview,
                                        videoAssetId: lesson.videoAssetId, quizId: lesson.quizId,
                                      }),
                                    });
                                    setCourse(result);
                                  } catch { pushToast(isEn ? 'Could not copy lesson' : 'تعذر نسخ الدرس', 'error'); }
                                  finally { setAdding(false); }
                                }}>{isEn ? 'Copy lesson' : 'نسخ الدرس'}</button>

                              <ConfirmRemoval
                                label={lesson.type === 'VIDEO' ? (isEn ? 'Delete episode' : 'حذف الحلقة')
                                  : (isEn ? 'Delete lesson' : 'حذف الدرس')}
                                name={pick(lesson, 'title').text || lesson.titleAr}
                                disabled={autoSaveState === 'SAVING'}
                                consequence={isEn
                                  ? 'Removes this lesson and its attachments from the draft. The original video and published version stay unchanged.'
                                  : 'سيُحذف الدرس ومرفقاته من المسودة فقط. ملف الفيديو الأصلي والنسخة المنشورة لن يتغيرا.'}
                                onConfirm={() => handleDeleteLesson(lesson.id)} />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Inline Attachment Upload Panel when a lesson is selected */}
            {attachmentDrawerLesson && (
              <div ref={attachmentPanel} tabIndex={-1} className="rounded-2xl border border-indigo-500/30 bg-slate-900 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-extrabold text-indigo-300">
                    {isEn ? 'Manage lesson attachments:' : 'إدارة مرفقات الدرس:'}{' '}
                    {pick(attachmentDrawerLesson, 'title').text ||
                      attachmentDrawerLesson.titleAr}
                  </h4>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setAttachmentDrawerLesson(null)}
                  >
                    {isEn ? 'Close' : 'إغلاق'}
                  </Button>
                </div>
                {attachmentDrawerLesson.attachments?.map((file: { id: string; titleAr: string }) => (
                  <div key={file.id} className="flex flex-wrap items-center justify-between gap-2">
                    <bdi className="break-all text-sm">{file.titleAr}</bdi>
                    <ConfirmRemoval label={isEn ? 'Delete attachment' : 'حذف المرفق'} name={file.titleAr}
                      consequence={isEn ? 'Removes this file from the draft lesson.' : 'سيُحذف المرفق من درس المسودة.'}
                      onConfirm={async () => {
                        if (!courseId) return;
                        try {
                          await apiFetch(`/instructor/attachments/${file.id}`, { method: 'DELETE' });
                          setAttachmentDrawerLesson(null);
                          const updated = await apiFetch(`/instructor/courses/${courseId}`);
                          setCourse(updated);
                          pushToast(isEn ? 'Attachment deleted' : 'تم حذف المرفق', 'info');
                        } catch (error) {
                          pushToast(error instanceof Error ? error.message : (isEn ? 'Unable to delete attachment' : 'تعذّر حذف المرفق'), 'error');
                        }
                      }} />
                  </div>
                ))}
                <form
                  onSubmit={handleUploadLessonAttachment}
                  className="grid gap-3 sm:grid-cols-3 items-end"
                >
                  <Field label={isEn ? 'Attachment Title' : 'عنوان الملف المرفق'}>
                    <TextInput
                      value={attTitle}
                      onChange={(e) => setAttTitle(e.target.value)}
                      placeholder={
                        isEn
                          ? 'e.g. Vaccination Schedule PDF'
                          : 'مثال: جدول التحصينات PDF'
                      }
                    />
                  </Field>
                  <Field label={isEn ? 'Select File' : 'اختر الملف'}>
                    <input
                      type="file"
                      onChange={(e) => setAttFile(e.target.files?.[0] ?? null)}
                      className="block w-full text-xs text-slate-300"
                    />
                  </Field>
                  {attFile && <FilePreview file={attFile} />}
                  <Button type="submit" variant="primary" size="sm" disabled={attBusy}>
                    {attBusy
                      ? isEn
                        ? 'Uploading...'
                        : 'جارٍ الرفع...'
                      : isEn
                      ? 'Upload Attachment'
                      : 'رفع المرفق'}
                  </Button>
                </form>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() => void handleNextStep(2)}
              >
                {isEn ? (
                  <ChevronLeft className="h-4 w-4" />
                ) : (
                  <ChevronRight className="h-4 w-4" />
                )}
                <span>{isEn ? 'Cover & introduction' : 'الغلاف والمقدمة'}</span>
              </Button>
              <Button
                type="button"
                variant="primary"
                data-testid="wizard-next-to-step-4"
                disabled={adding || autoSaveState === 'SAVING'}
                onClick={() => void handleNextStep(4)}
              >
                <span>
                  {isEn
                    ? 'Save & Continue to Pricing'
                    : 'حفظ والمتابعة إلى السعر والمراجعة'}
                </span>
                {isEn ? (
                  <ChevronRight className="h-4 w-4" />
                ) : (
                  <ChevronLeft className="h-4 w-4" />
                )}
              </Button>
            </div>
          </Card>
        </div>
      )}

      {/* STEP 4: Pricing, Visitor/Student Preview, Missing Checklist & Publish/Submit */}
      {step === 4 && (
        <div className="space-y-6" data-testid="wizard-step-4-panel">
          <Card className="p-6 space-y-6">
            <div className="border-b border-slate-800 pb-3">
              <h3 className="text-base font-extrabold text-slate-100">
                {isEn
                  ? 'Pricing and publication'
                  : 'السعر والمراجعة قبل النشر'}
              </h3>
              <p className="text-xs text-slate-400">
                {isEn
                  ? 'Set your course pricing policy, preview the course experience as a visitor or enrolled student, and verify all requirements before publishing.'
                  : 'حدد سياسة تسعير الكورس، وعاين تجربة الكورس كزائر أو كطالب مشترك، وتأكد من اكتمال المتطلبات قبل النشر.'}
              </p>
            </div>

            <div className="grid gap-6 lg:grid-cols-12">
              {/* Pricing & Access Configuration */}
              <div className="lg:col-span-6 space-y-4">
                <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-4">
                  <h4 className="text-sm font-extrabold text-slate-100">
                    {isEn ? 'Pricing & Enrollment Settings' : 'إعدادات السعر والاشتراك'}
                  </h4>

                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      data-testid="pricing-mode-paid"
                      onClick={() => {
                        setIsFree(false);
                        markDirty();
                      }}
                      className={`rounded-xl border p-3 text-start transition-colors ${
                        !isFree
                          ? 'border-bosla-borderActive bg-bosla-primary/15 text-bosla-ink'
                          : 'border-bosla-line bg-bosla-surface text-bosla-muted'
                      }`}
                    >
                      <p className="text-xs font-extrabold">
                        {isEn ? 'Paid Course' : 'كورس مدفوع'}
                      </p>
                      <p className="text-[11px] opacity-80">
                        {isEn
                          ? 'Available via membership or individual purchase'
                          : 'متاح عبر العضوية أو الشراء المنفرد'}
                      </p>
                    </button>

                    <button
                      type="button"
                      data-testid="pricing-mode-free"
                      onClick={() => {
                        setIsFree(true);
                        markDirty();
                      }}
                      className={`rounded-xl border p-3 text-start transition-colors ${
                        isFree
                          ? 'border-bosla-success bg-bosla-success/15 text-bosla-ink'
                          : 'border-bosla-line bg-bosla-surface text-bosla-muted'
                      }`}
                    >
                      <p className="text-xs font-extrabold">
                        {isEn ? 'Completely Free Course' : 'كورس مجاني بالكامل'}
                      </p>
                      <p className="text-[11px] opacity-80">
                        {isEn
                          ? 'All lessons unlocked for free'
                          : 'جميع دروسه مفتوحة مجاناً'}
                      </p>
                    </button>
                  </div>

                  {!isFree && (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field
                        label={
                          isEn
                            ? 'Individual Purchase Price (EGP) *'
                            : 'سعر الشراء المنفرد (بالجنيه المصري EGP) *'
                        }
                      >
                        <TextInput
                          id="wizard-field-priceCents"
                          data-testid="wizard-input-price-egp"
                          type="number"
                          min={1}
                          step="0.01"
                          value={priceEgp}
                          onChange={(e) => {
                            setPriceEgp(e.target.value);
                            markDirty();
                          }}
                        />
                      </Field>

                      {mode === 'admin' && (
                        <Field id="wizard-price-usd" label={isEn ? 'International price (USD)' : 'السعر خارج مصر (USD)'}>
                          <TextInput id="wizard-price-usd" type="number" min="0" max="1000000" step="0.01" value={priceUsd}
                            onChange={(event) => { setPriceUsd(event.target.value); markDirty(); }}
                             />
                        </Field>
                      )}
                      <Field
                        label={
                          isEn
                            ? 'Compare-at Price (Optional, EGP)'
                            : 'السعر قبل الخصم (اختياري EGP)'
                        }
                      >
                        <TextInput
                          type="number"
                          min={0}
                          step="0.01"
                          value={compareAtPriceEgp}
                          onChange={(e) => {
                            setCompareAtPriceEgp(e.target.value);
                            markDirty();
                          }}
                          placeholder="650"
                        />
                      </Field>

                      <div className="sm:col-span-2 space-y-2 pt-1">
                        <label className="flex items-center gap-2 text-xs font-bold text-slate-200">
                          <input
                            type="checkbox"
                            checked={includedInMembership}
                            onChange={(e) => {
                              setIncludedInMembership(e.target.checked);
                              markDirty();
                            }}
                            className="h-4 w-4 rounded accent-indigo-600"
                          />
                          <span>
                            {isEn
                              ? 'Included in monthly and annual memberships'
                              : 'مشمول ضمن باقات العضوية الشهرية والسنوية'}
                          </span>
                        </label>
                        <label className="flex items-center gap-2 text-xs font-bold text-slate-200">
                          <input
                            type="checkbox"
                            checked={allowIndividualPurchase}
                            onChange={(e) => {
                              setAllowIndividualPurchase(e.target.checked);
                              markDirty();
                            }}
                            className="h-4 w-4 rounded accent-indigo-600"
                          />
                          <span>
                            {isEn
                              ? 'Allow individual course purchase without membership'
                              : 'السماح بشراء هذا الكورس منفرداً بدون عضوية'}
                          </span>
                        </label>
                      </div>
                    </div>
                  )}
                </div>

                {/* Missing Requirements Checklist with Jump Links (Section 2) */}
                <div
                  data-testid="wizard-missing-checklist"
                  className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-extrabold text-slate-100">
                      {isEn
                        ? 'Pre-Publish Course Readiness Checklist'
                        : 'قائمة التحقق من اكتمال الكورس قبل النشر'}
                    </h4>
                    <Badge tone={completeness.readyToPublish ? 'success' : 'warning'}>
                      {completeness.readyToPublish
                        ? isEn
                          ? `Ready to publish (${formatNumber(100)}%)`
                          : 'جاهز للنشر 100%'
                        : isEn
                        ? `${formatNumber(completeness.missingItems.length)} requirements left`
                        : `متبقي ${formatNumber(completeness.missingItems.length)} متطلبات`}
                    </Badge>
                  </div>

                  {completeness.readyToPublish ? (
                    <AlertBanner
                      tone="success"
                      title={
                        isEn
                          ? 'All publishing requirements complete!'
                          : 'جميع متطلبات النشر مكتملة!'
                      }
                    >
                      {isEn
                        ? 'The course has a title, description, category, cover image, lessons, and playback-ready videos.'
                        : 'الكورس يحتوي على العنوان، الوصف، التصنيف، صورة الغلاف، الدروس، وفيديوهات جاهزة للتشغيل.'}
                    </AlertBanner>
                  ) : (
                    <ul className="space-y-2">
                      {completeness.missingItems.map((item) => (
                        <li
                          key={item.code}
                          data-testid={`missing-item-${item.code}`}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-950/30 px-3 py-2 text-xs"
                        >
                          <div className="flex items-center gap-2 text-amber-200 font-semibold">
                            <AlertTriangle className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                            <span>{formatWizardIssueLabel(item.labelAr, isEn)}</span>
                          </div>
                          <button
                            type="button"
                            data-testid={`jump-to-missing-${item.code}`}
                            onClick={() => {
                              setStep(item.step);
                              window.setTimeout(() => {
                                const el = document.getElementById(
                                  `wizard-field-${item.fieldKey}`,
                                );
                                el?.focus();
                              }, 80);
                            }}
                            className="rounded-lg bg-amber-500/20 px-2.5 py-1 text-[11px] font-extrabold text-amber-200 hover:bg-amber-500/30"
                          >
                            {isEn
                              ? `Go to Step ${formatNumber(item.step)} →`
                              : `الانتقال للخطوة ${formatNumber(item.step)} ←`}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              {/* Interactive Visitor vs. Student Preview (Section 2 & Section 3) */}
              <div
                data-testid="course-visitor-student-preview"
                className="lg:col-span-6 rounded-2xl border border-indigo-500/25 bg-slate-950/90 p-5 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-extrabold text-slate-100">
                      {isEn ? 'Pre-Publish Course Preview' : 'معاينة الكورس قبل النشر'}
                    </h4>
                    <p className="text-[11px] text-slate-400">
                      {isEn
                        ? 'Compare what an unsubscribed visitor sees versus an enrolled student.'
                        : 'تحقق من الفرق بين ما يراه الزائر غير المشترك وما يراه الطالب المشترك.'}
                    </p>
                  </div>

                  <div className="inline-flex rounded-xl border border-slate-800 bg-slate-900 p-1">
                    <button
                      type="button"
                      data-testid="preview-as-visitor-btn"
                      onClick={() => setPreviewRole('VISITOR')}
                      className={`rounded-lg px-3 py-1 text-xs font-extrabold transition-colors ${
                        previewRole === 'VISITOR'
                          ? 'bg-indigo-600 text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {isEn ? 'Preview as Visitor' : 'معاينة كزائر'}
                    </button>
                    <button
                      type="button"
                      data-testid="preview-as-student-btn"
                      onClick={() => setPreviewRole('STUDENT')}
                      className={`rounded-lg px-3 py-1 text-xs font-extrabold transition-colors ${
                        previewRole === 'STUDENT'
                          ? 'bg-emerald-600 text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {isEn ? 'Preview as Student' : 'معاينة كطالب مشترك'}
                    </button>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3.5 space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-200">
                      {previewRole === 'VISITOR'
                        ? isEn
                          ? 'Visitor view (before purchase or membership):'
                          : 'منظور الزائر (قبل الشراء أو الاشتراك):'
                        : isEn
                        ? 'Enrolled student view (after activation):'
                        : 'منظور الطالب المشترك (بعد التفعيل):'}
                    </span>
                    <span className="font-extrabold text-indigo-300">
                      {isFree
                        ? isEn
                          ? 'Completely Free'
                          : 'مجاني بالكامل'
                        : formatEgp(Math.round(Number(priceEgp || 0) * 100))}
                    </span>
                  </div>

                  <div className="divide-y divide-slate-800 rounded-xl border border-slate-800 bg-slate-950">
                    {allLessons.length === 0 ? (
                      <p className="p-4 text-center text-xs text-slate-400">
                        {isEn
                          ? 'Add lessons in the curriculum to preview them here.'
                          : 'أضف دروساً في المنهج لمعاينتها هنا.'}
                      </p>
                    ) : (
                      allLessons.map((lesson: any, idx: number) => {
                        const accessible =
                          previewRole === 'STUDENT' ||
                          isFree ||
                          Boolean(lesson.isFreePreview);
                        return (
                          <div
                            key={lesson.id}
                            className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              {accessible ? (
                                <PlayCircle className="h-4 w-4 text-emerald-400 shrink-0" />
                              ) : (
                                <Lock className="h-4 w-4 text-amber-400 shrink-0" />
                              )}
                              <span className="font-semibold text-slate-200 truncate">
                                {formatNumber(idx + 1)}.{' '}
                                {pick(lesson, 'title').text || lesson.titleAr}
                              </span>
                            </div>
                            <Badge tone={accessible ? 'success' : 'warning'}>
                              {accessible
                                ? previewRole === 'VISITOR'
                                  ? isEn
                                    ? 'Free preview available'
                                    : 'معاينة مجانية متاحة'
                                  : isEn
                                  ? 'Available to watch'
                                  : 'متاح للمشاهدة'
                                : isEn
                                ? 'Locked — Subscription required'
                                : 'مقفل — يتطلب اشتراك'}
                            </Badge>
                          </div>
                        );
                      })
                    )}
                  </div>

                  {course?.slug && course?.status === 'PUBLISHED' && (
                    <div className="flex justify-end pt-1">
                      <Link
                        href={`/courses/${course.slug}`}
                        target="_blank"
                        className="inline-flex items-center gap-1.5 text-xs font-extrabold text-indigo-300 hover:underline"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        {isEn
                          ? 'Open published course page in new tab'
                          : 'فتح صفحة الكورس المنشورة في تبويب جديد'}
                      </Link>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Bottom Primary Publish / Submit Action Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-4">
              <Button
                type="button"
                variant="secondary"
                onClick={() => void handleNextStep(3)}
              >
                {isEn ? (
                  <ChevronLeft className="h-4 w-4" />
                ) : (
                  <ChevronRight className="h-4 w-4" />
                )}
                <span>
                  {isEn ? 'Back to curriculum' : 'رجوع للمنهج'}
                </span>
              </Button>

              <div className="flex flex-wrap items-center gap-2.5">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={creatingDraft || publishingBusy}
                  onClick={() => void performServerSave()}
                >
                  <Save className="h-4 w-4" />
                  {isEn ? 'Save Draft & Return Later' : 'حفظ كمسودة والعودة لاحقاً'}
                </Button>

                <Button
                  type="button"
                  variant="primary"
                  size="lg"
                  data-testid="wizard-primary-publish-or-submit-btn"
                  disabled={publishingBusy || videosPending || autoSaveState === 'SAVING' || !completeness.readyToPublish}
                  onClick={() => void handlePublishOrSubmit()}
                >
                  {publishingBusy ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      {isEn ? 'Processing...' : 'جارٍ التنفيذ...'}
                    </>
                  ) : mode === 'admin' ? (
                    <>
                      {isEn
                        ? 'Publish Course Directly'
                        : 'نشر الكورس مباشرة في الأكاديمية'}
                    </>
                  ) : (
                    <>
                      <Send className="h-4 w-4" />
                      {isEn
                        ? 'Submit Course for Admin Review'
                        : 'إرسال الكورس للمراجعة الإدارية'}
                    </>
                  )}
                </Button>
              </div>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
