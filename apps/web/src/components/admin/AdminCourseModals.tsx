'use client';

import React, { useMemo, useRef } from 'react';
import { X } from 'lucide-react';
import { useI18n } from '@/i18n/I18nProvider';
import { CourseWizardEditor } from '@/components/instructor/CourseWizardEditor';

export function AdminCreateCourseModal({
  open = true,
  categories,
  instructors,
  users,
  onClose,
  onCreated,
}: {
  open?: boolean;
  categories: any[];
  instructors?: any[];
  users?: any[];
  onClose: () => void;
  onCreated: (created?: any, openEditorAfter?: boolean) => void | Promise<void>;
}) {
  const { isEn } = useI18n();
  const createdDraftIdRef = useRef<string | null>(null);
  const resolvedInstructors = useMemo(() => {
    if (Array.isArray(instructors) && instructors.length > 0) return instructors;
    if (Array.isArray(users) && users.length > 0) {
      const filtered = users.filter(
        (u) =>
          u.role === 'INSTRUCTOR' ||
          u.role === 'ADMIN' ||
          u.role === 'SUPER_ADMIN' ||
          (Array.isArray(u.assignedUserRoles) &&
            u.assignedUserRoles.some((r: any) => r.role?.code === 'INSTRUCTOR')),
      );
      return filtered.length > 0 ? filtered : users;
    }
    return [];
  }, [instructors, users]);

  if (!open) return null;

  const handleClose = () => {
    const draftId = createdDraftIdRef.current;
    createdDraftIdRef.current = null;
    if (draftId) {
      void onCreated({ id: draftId }, false);
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#050A24]/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={isEn ? 'Create New Course (4 Steps)' : 'إنشاء كورس جديد (4 خطوات)'}
    >
      <div className="max-h-[92vh] w-full max-w-5xl overflow-y-auto rounded-3xl border border-bosla-line bg-bosla-surface text-bosla-ink p-4 sm:p-6 shadow-2xl">
        <div className="mb-3 flex items-center justify-between border-b border-bosla-line pb-3">
          <h2 className="text-base font-extrabold text-bosla-ink">
            {isEn ? 'Course Creation & Publishing Wizard (4 Steps)' : 'معالج إنشاء ونشر كورس جديد (4 خطوات)'}
          </h2>
          <button
            type="button"
            onClick={handleClose}
            aria-label={isEn ? 'Close' : 'إغلاق'}
            className="rounded-xl p-1.5 text-bosla-muted hover:bg-bosla-surfaceHover hover:text-bosla-ink cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <CourseWizardEditor
          mode="admin"
          categories={categories}
          instructors={resolvedInstructors}
          onCourseCreated={(newId) => {
            // Do not trigger parent list reload mid-wizard (loadEverything unmounts the modal before Step 2)
            createdDraftIdRef.current = newId;
          }}
          onCoursePublishedOrSubmitted={(course) => {
            createdDraftIdRef.current = null;
            void onCreated(course, false);
            onClose();
          }}
          onClose={handleClose}
        />
      </div>
    </div>
  );
}

export function AdminEditCoursePanel({
  course,
  onClose,
  categories,
  users,
  onUpdated,
}: {
  course: any;
  onClose: () => void;
  categories: any[];
  users?: any[];
  onUpdated?: (updatedCourse?: any) => void | Promise<void>;
  onPublish?: (id: string) => void | Promise<void>;
  onUnpublish?: (id: string) => void | Promise<void>;
}) {
  const resolvedInstructors = useMemo(() => {
    if (Array.isArray(users) && users.length > 0) {
      const filtered = users.filter(
        (u) =>
          u.role === 'INSTRUCTOR' ||
          u.role === 'ADMIN' ||
          u.role === 'SUPER_ADMIN',
      );
      return filtered.length > 0 ? filtered : users;
    }
    return [];
  }, [users]);

  if (!course?.id) return null;

  return (
    <div data-testid="admin-edit-course-panel">
      <CourseWizardEditor
        mode="admin"
        initialCourseId={course.id}
        categories={categories}
        instructors={resolvedInstructors}
        onCoursePublishedOrSubmitted={(updated) => {
          void onUpdated?.(updated);
        }}
        onClose={onClose}
      />
    </div>
  );
}

export function AdminCourseCurriculumModal({
  courseId,
  onClose,
  onUpdated,
}: {
  courseId: string;
  onClose: () => void;
  onUpdated: () => void;
}) {
  const { isEn } = useI18n();
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#050A24]/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={isEn ? 'Manage Course Curriculum & Lessons' : 'إدارة محتوى الكورس والدروس'}
    >
      <div className="max-h-[92vh] w-full max-w-5xl overflow-y-auto rounded-3xl border border-bosla-line bg-bosla-surface text-bosla-ink p-4 sm:p-6 shadow-2xl">
        <div className="mb-3 flex items-center justify-between border-b border-bosla-line pb-3">
          <h2 className="text-base font-extrabold text-bosla-ink">
            {isEn ? 'Course Curriculum & Lessons Wizard (4 Steps)' : 'معالج إدارة وتحديث الكورس والدروس (4 خطوات)'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={isEn ? 'Close' : 'إغلاق'}
            className="rounded-xl p-1.5 text-bosla-muted hover:bg-bosla-surfaceHover hover:text-bosla-ink cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <CourseWizardEditor
          mode="admin"
          initialCourseId={courseId}
          onCoursePublishedOrSubmitted={() => {
            onUpdated();
            onClose();
          }}
          onClose={onClose}
        />
      </div>
    </div>
  );
}
