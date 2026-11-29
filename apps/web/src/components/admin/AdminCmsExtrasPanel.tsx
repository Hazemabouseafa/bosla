'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowDown,
  ArrowUp,
  Briefcase,
  Eye,
  EyeOff,
  Plus,
  Save,
  Trash2,
  Users,
} from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useI18n } from '@/i18n/I18nProvider';
import {
  Badge,
  Button,
  Card,
  Field,
  inputClassName,
  textareaClassName,
} from '@/components/ui/primitives';

export function AdminCmsExtrasPanel() {
  const { pushToast } = useAuth();
  const { isEn, pick, formatNumber } = useI18n();
  const isEnRef = useRef(isEn);
  isEnRef.current = isEn;
  const [careers, setCareers] = useState<any[]>([]);
  const [trainers, setTrainers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [careerForm, setCareerForm] = useState({
    id: '',
    titleAr: '',
    departmentAr: '',
    locationAr: 'القاهرة / عن بُعد',
    employmentTypeAr: 'دوام كامل',
    summaryAr: '',
    applyUrl: '',
    applyEmail: '',
    isPublished: true,
    sortOrder: '0',
  });
  const [savingCareer, setSavingCareer] = useState(false);
  const [savingTrainers, setSavingTrainers] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [cRes, tRes] = await Promise.all([
        apiFetch<any[]>('/admin/careers'),
        apiFetch<any[]>('/admin/trainers/homepage'),
      ]);
      setCareers(Array.isArray(cRes) ? cRes : []);
      setTrainers(Array.isArray(tRes) ? tRes : []);
    } catch (err: any) {
      pushToast(
        err?.message ||
          (isEnRef.current
            ? 'Unable to load careers & trainers management'
            : 'تعذر تحميل إدارة الوظائف والمدربين'),
        'error',
      );
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSaveCareer = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCareer(true);
    try {
      await apiFetch('/admin/careers', {
        method: 'POST',
        body: JSON.stringify({
          ...(careerForm.id ? { id: careerForm.id } : {}),
          titleAr: careerForm.titleAr.trim(),
          departmentAr: careerForm.departmentAr.trim() || null,
          locationAr: careerForm.locationAr.trim() || null,
          employmentTypeAr: careerForm.employmentTypeAr.trim() || null,
          summaryAr: careerForm.summaryAr.trim(),
          applyUrl: careerForm.applyUrl.trim() || null,
          applyEmail: careerForm.applyEmail.trim() || null,
          isPublished: careerForm.isPublished,
          sortOrder: Number(careerForm.sortOrder || 0),
        }),
      });
      pushToast(
        isEn ? 'Job opening saved successfully' : 'تم حفظ الفرصة الوظيفية بنجاح',
        'success',
      );
      setCareerForm({
        id: '',
        titleAr: '',
        departmentAr: '',
        locationAr: 'القاهرة / عن بُعد',
        employmentTypeAr: 'دوام كامل',
        summaryAr: '',
        applyUrl: '',
        applyEmail: '',
        isPublished: true,
        sortOrder: '0',
      });
      await loadData();
    } catch (err: any) {
      pushToast(
        err?.message || (isEn ? 'Unable to save job opening' : 'تعذر حفظ الفرصة الوظيفية'),
        'error',
      );
    } finally {
      setSavingCareer(false);
    }
  };

  const handleDeleteCareer = async (id: string) => {
    try {
      await apiFetch(`/admin/careers/${id}`, { method: 'DELETE' });
      pushToast(isEn ? 'Job opening deleted' : 'تم حذف الفرصة الوظيفية', 'info');
      await loadData();
    } catch (err: any) {
      pushToast(err?.message || (isEn ? 'Unable to delete' : 'تعذر الحذف'), 'error');
    }
  };

  const moveTrainer = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= trainers.length) return;
    setTrainers((prev) => {
      const next = [...prev];
      const temp = next[idx];
      next[idx] = next[target];
      next[target] = temp;
      return next.map((item, i) => ({ ...item, homepageSortOrder: (i + 1) * 10 }));
    });
  };

  const toggleTrainerVisibility = (userId: string) => {
    setTrainers((prev) =>
      prev.map((t) =>
        t.userId === userId ? { ...t, showOnHomepage: !t.showOnHomepage } : t,
      ),
    );
  };

  const handleSaveTrainersOrder = async () => {
    setSavingTrainers(true);
    try {
      const res = await apiFetch<any[]>('/admin/trainers/homepage', {
        method: 'PUT',
        body: JSON.stringify({
          items: trainers.map((t, idx) => ({
            userId: t.userId,
            showOnHomepage: Boolean(t.showOnHomepage),
            homepageSortOrder: (idx + 1) * 10,
          })),
        }),
      });
      setTrainers(Array.isArray(res) ? res : trainers);
      pushToast(
        isEn
          ? 'Homepage trainers order & visibility saved'
          : 'تم حفظ ترتيب وظهور المدربين على الصفحة الرئيسية',
        'success',
      );
    } catch (err: any) {
      pushToast(
        err?.message || (isEn ? 'Unable to save trainers order' : 'تعذر حفظ ترتيب المدربين'),
        'error',
      );
    } finally {
      setSavingTrainers(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Careers Management */}
      <Card className="p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#EEF0FF] flex items-center gap-2">
              <Briefcase className="h-5 w-5 text-[#8CA2FF]" />
              {isEn
                ? 'Careers Quick Publish (/careers)'
                : 'الإضافة السريعة لصفحة الوظائف (/careers)'}
            </h2>
            <p className="text-xs text-[#A9B1E0] mt-1">
              {isEn
                ? 'For bilingual drafts, salary visibility, deadlines, applicant CVs, and statuses, open the dedicated Careers & Job Applications workspace.'
                : 'لإدارة النسخ المستقلة (AR/EN)، نطاق الراتب، المواعيد النهائية، وطلبات التوظيف والسير الذاتية افتح قسم «الوظائف وطلبات التوظيف».'}
            </p>
          </div>
          <Link href="/admin/careers">
            <Button type="button" variant="outline" size="sm">
              {isEn ? 'Open Careers & Applications' : 'فتح قسم الوظائف وطلبات التوظيف'}
            </Button>
          </Link>
        </div>

        <form onSubmit={handleSaveCareer} className="grid gap-3 md:grid-cols-3 rounded-xl border border-[#8CA2FF]/15 bg-[#0B1440] p-4">
          <Field label={isEn ? 'Job Title *' : 'المسمى الوظيفي *'} required>
            <input
              value={careerForm.titleAr}
              onChange={(e) => setCareerForm({ ...careerForm, titleAr: e.target.value })}
              placeholder={
                isEn
                  ? 'Poultry Production Specialist / Instructional Designer'
                  : 'أخصائي إنتاج داجني / مصمم تعليمي'
              }
              className={inputClassName}
              required
            />
          </Field>
          <Field label={isEn ? 'Department' : 'القسم'}>
            <input
              value={careerForm.departmentAr}
              onChange={(e) => setCareerForm({ ...careerForm, departmentAr: e.target.value })}
              placeholder={isEn ? 'Academic Content / Operations' : 'المحتوى العلمي / العمليات'}
              className={inputClassName}
            />
          </Field>
          <Field label={isEn ? 'Location & Work Mode' : 'الموقع ونمط العمل'}>
            <input
              value={careerForm.locationAr}
              onChange={(e) => setCareerForm({ ...careerForm, locationAr: e.target.value })}
              placeholder={isEn ? 'Cairo / Remote' : 'القاهرة / عن بُعد'}
              className={inputClassName}
            />
          </Field>
          <div className="md:col-span-3">
            <Field label={isEn ? 'Role Description & Responsibilities *' : 'وصف الدور والمهام *'} required>
              <textarea
                rows={3}
                value={careerForm.summaryAr}
                onChange={(e) => setCareerForm({ ...careerForm, summaryAr: e.target.value })}
                placeholder={
                  isEn
                    ? 'Clear summary of responsibilities and required experience...'
                    : 'ملخص واضح للمهام والخبرة المطلوبة...'
                }
                className={textareaClassName}
                required
              />
            </Field>
          </div>
          <Field label={isEn ? 'External Application URL (optional)' : 'رابط التقديم الخارجي (اختياري)'}>
            <input
              dir="ltr"
              value={careerForm.applyUrl}
              onChange={(e) => setCareerForm({ ...careerForm, applyUrl: e.target.value })}
              placeholder="https://forms..."
              className={inputClassName}
            />
          </Field>
          <Field label={isEn ? 'Or Direct Application Email (optional)' : 'أو بريد التقديم المباشر (اختياري)'}>
            <input
              dir="ltr"
              type="email"
              value={careerForm.applyEmail}
              onChange={(e) => setCareerForm({ ...careerForm, applyEmail: e.target.value })}
              placeholder="careers@boslaagri.com"
              className={inputClassName}
            />
          </Field>
          <div className="flex items-end gap-3">
            <label className="flex items-center gap-2 text-xs font-bold text-[#EEF0FF] pb-2 cursor-pointer">
              <input
                type="checkbox"
                checked={careerForm.isPublished}
                onChange={(e) => setCareerForm({ ...careerForm, isPublished: e.target.checked })}
              />
              {isEn ? 'Published to public' : 'منشورة للجمهور'}
            </label>
            <Button type="submit" variant="primary" size="sm" disabled={savingCareer}>
              <Plus className="h-4 w-4" />
              {savingCareer
                ? isEn
                  ? 'Saving...'
                  : 'جاري الحفظ...'
                : careerForm.id
                  ? isEn
                    ? 'Update Opening'
                    : 'تحديث الفرصة'
                  : isEn
                    ? 'Publish Opening'
                    : 'نشر الفرصة'}
            </Button>
          </div>
        </form>

        <div className="space-y-2 text-xs">
          {careers.length === 0 ? (
            <p className="text-[#A9B1E0]">
              {isEn ? 'No job openings added yet.' : 'لا توجد فرص وظيفية مضافة حالياً.'}
            </p>
          ) : (
            careers.map((job) => (
              <div
                key={job.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#8CA2FF]/15 bg-[#070D2B] p-3.5"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-[#EEF0FF]">
                      {isEn ? pick(job, 'title').text || job.titleAr : job.titleAr}
                    </span>
                    <Badge tone={job.isPublished ? 'success' : 'neutral'}>
                      {job.isPublished
                        ? isEn
                          ? 'Published'
                          : 'منشورة'
                        : isEn
                          ? 'Draft'
                          : 'مسودة'}
                    </Badge>
                    {job.departmentAr && (
                      <Badge tone="info">
                        {isEn ? pick(job, 'department').text || job.departmentAr : job.departmentAr}
                      </Badge>
                    )}
                  </div>
                  <p className="text-[#A9B1E0] line-clamp-2">
                    {isEn ? pick(job, 'summary').text || job.summaryAr : job.summaryAr}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setCareerForm({
                        id: job.id,
                        titleAr: job.titleAr,
                        departmentAr: job.departmentAr || '',
                        locationAr: job.locationAr || '',
                        employmentTypeAr: job.employmentTypeAr || '',
                        summaryAr: job.summaryAr,
                        applyUrl: job.applyUrl || '',
                        applyEmail: job.applyEmail || '',
                        isPublished: Boolean(job.isPublished),
                        sortOrder: String(job.sortOrder || 0),
                      })
                    }
                  >
                    {isEn ? 'Edit' : 'تعديل'}
                  </Button>
                  <Button
                    type="button"
                    variant="danger"
                    size="sm"
                    onClick={() => void handleDeleteCareer(job.id)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {isEn ? 'Delete' : 'حذف'}
                  </Button>
                </div>
              </div>
            ))
          )}
        </div>
      </Card>

      {/* Homepage Trainers Ordering & Visibility */}
      <Card className="p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#EEF0FF] flex items-center gap-2">
              <Users className="h-5 w-5 text-[#77E2B5]" />
              {isEn
                ? 'Homepage Trainers Order & Visibility (Marquee)'
                : 'ترتيب وظهور المدربين في شريط الصفحة الرئيسية (Marquee)'}
            </h2>
            <p className="text-xs text-[#A9B1E0] mt-1">
              {isEn
                ? 'Choose which trainers appear on the academy homepage and order their display sequence.'
                : 'حدّد المدربين الظاهرين في واجهة الأكاديمية ورتّب أولوية ظهورهم بالتسلسل الفعلي.'}
            </p>
          </div>
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={handleSaveTrainersOrder}
            disabled={savingTrainers || loading}
          >
            <Save className="h-4 w-4" />
            {savingTrainers
              ? isEn
                ? 'Saving...'
                : 'جاري الحفظ...'
              : isEn
                ? 'Save Order'
                : 'حفظ الترتيب'}
          </Button>
        </div>

        <div className="space-y-2 text-xs">
          {trainers.map((t, idx) => (
            <div
              key={t.userId}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#8CA2FF]/15 bg-[#070D2B] p-3"
            >
              <div className="flex items-center gap-3">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-[#1536B5]/25 font-bold text-[#8CA2FF] tabular-nums">
                  {idx + 1}
                </span>
                <div>
                  <p className="font-bold text-[#EEF0FF]">{t.fullName}</p>
                  <p className="text-[#A9B1E0]">
                    {isEn
                      ? `${pick(t, 'headline').text || t.headlineAr || 'Academy Instructor'} • ${formatNumber(t.publishedCoursesCount || 0)} published courses`
                      : `${t.headlineAr || 'مدرب بالأكاديمية'} • ${t.publishedCoursesCount || 0} كورسات منشورة`}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => moveTrainer(idx, -1)}
                  disabled={idx === 0}
                  aria-label={isEn ? 'Move up' : 'تحريك لأعلى'}
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => moveTrainer(idx, 1)}
                  disabled={idx === trainers.length - 1}
                  aria-label={isEn ? 'Move down' : 'تحريك لأسفل'}
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </Button>
                <Button
                  type="button"
                  variant={t.showOnHomepage ? 'success' : 'outline'}
                  size="sm"
                  onClick={() => toggleTrainerVisibility(t.userId)}
                >
                  {t.showOnHomepage ? (
                    <>
                      <Eye className="h-3.5 w-3.5" />
                      {isEn ? 'Visible on Home' : 'ظاهر بالرئيسية'}
                    </>
                  ) : (
                    <>
                      <EyeOff className="h-3.5 w-3.5" />
                      {isEn ? 'Hidden' : 'مخفي'}
                    </>
                  )}
                </Button>
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
