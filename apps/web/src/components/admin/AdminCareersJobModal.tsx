'use client';

import React, { useEffect, useState } from 'react';
import { Briefcase, Eye, MapPin, Save } from 'lucide-react';
import type { CareerEmploymentTypeValue, CareerWorkModeValue } from '@bosla/shared';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useI18n } from '@/i18n/I18nProvider';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  Field,
  NativeModal,
  inputClassName,
  selectClassName,
  textareaClassName,
} from '@/components/ui/primitives';
import {
  EMPLOYMENT_TYPE_OPTIONS,
  WORK_MODE_OPTIONS,
  formatSalaryRangeText,
  getEmploymentTypeLabel,
  getWorkModeLabel,
} from './careers-ui-meta';

interface JobFormState {
  id: string;
  slug: string;
  titleAr: string;
  titleEn: string;
  departmentAr: string;
  departmentEn: string;
  locationAr: string;
  locationEn: string;
  workMode: CareerWorkModeValue;
  employmentTypeCode: CareerEmploymentTypeValue;
  summaryAr: string;
  summaryEn: string;
  responsibilitiesAr: string;
  responsibilitiesEn: string;
  requirementsAr: string;
  requirementsEn: string;
  experienceRequiredAr: string;
  experienceRequiredEn: string;
  salaryMin: string;
  salaryMax: string;
  salaryCurrency: string;
  salaryVisible: boolean;
  applicationDeadline: string;
  headcount: string;
  sortOrder: string;
}

function toLocalDateTimeInput(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function emptyJobState(): JobFormState {
  return {
    id: '',
    slug: '',
    titleAr: '',
    titleEn: '',
    departmentAr: '',
    departmentEn: '',
    locationAr: 'القاهرة',
    locationEn: 'Cairo',
    workMode: 'ONSITE',
    employmentTypeCode: 'FULL_TIME',
    summaryAr: '',
    summaryEn: '',
    responsibilitiesAr: '',
    responsibilitiesEn: '',
    requirementsAr: '',
    requirementsEn: '',
    experienceRequiredAr: '',
    experienceRequiredEn: '',
    salaryMin: '',
    salaryMax: '',
    salaryCurrency: 'EGP',
    salaryVisible: false,
    applicationDeadline: '',
    headcount: '1',
    sortOrder: '0',
  };
}

export function AdminCareersJobModal({
  open,
  job,
  onClose,
  onSaved,
}: {
  open: boolean;
  job: any | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const { pushToast } = useAuth();
  const { isEn, formatNumber } = useI18n();
  const [form, setForm] = useState<JobFormState>(() => emptyJobState());
  const [editLocaleTab, setEditLocaleTab] = useState<'ar' | 'en'>('ar');
  const [previewMode, setPreviewMode] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setPreviewMode(false);
    setEditLocaleTab('ar');
    if (job) {
      setForm({
        id: job.id || '',
        slug: job.slug || '',
        titleAr: job.titleAr || '',
        titleEn: job.titleEn || '',
        departmentAr: job.departmentAr || '',
        departmentEn: job.departmentEn || '',
        locationAr: job.locationAr || '',
        locationEn: job.locationEn || '',
        workMode: (job.workMode || 'ONSITE') as CareerWorkModeValue,
        employmentTypeCode: (job.employmentTypeCode || 'FULL_TIME') as CareerEmploymentTypeValue,
        summaryAr: job.summaryAr || '',
        summaryEn: job.summaryEn || '',
        responsibilitiesAr: job.responsibilitiesAr || '',
        responsibilitiesEn: job.responsibilitiesEn || '',
        requirementsAr: job.requirementsAr || '',
        requirementsEn: job.requirementsEn || '',
        experienceRequiredAr: job.experienceRequiredAr || '',
        experienceRequiredEn: job.experienceRequiredEn || '',
        salaryMin: job.salaryMin != null ? String(job.salaryMin) : '',
        salaryMax: job.salaryMax != null ? String(job.salaryMax) : '',
        salaryCurrency: job.salaryCurrency || 'EGP',
        salaryVisible: Boolean(job.salaryVisible),
        applicationDeadline: toLocalDateTimeInput(job.applicationDeadline),
        headcount: String(job.headcount ?? 1),
        sortOrder: String(job.sortOrder ?? 0),
      });
    } else {
      setForm(emptyJobState());
    }
  }, [job, open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        ...(form.id ? { id: form.id } : {}),
        ...(form.slug.trim() ? { slug: form.slug.trim().toLowerCase() } : {}),
        titleAr: form.titleAr.trim(),
        titleEn: form.titleEn.trim() || null,
        departmentAr: form.departmentAr.trim() || null,
        departmentEn: form.departmentEn.trim() || null,
        locationAr: form.locationAr.trim() || null,
        locationEn: form.locationEn.trim() || null,
        workMode: form.workMode,
        employmentTypeCode: form.employmentTypeCode,
        summaryAr: form.summaryAr.trim(),
        summaryEn: form.summaryEn.trim() || null,
        responsibilitiesAr: form.responsibilitiesAr.trim() || null,
        responsibilitiesEn: form.responsibilitiesEn.trim() || null,
        requirementsAr: form.requirementsAr.trim() || null,
        requirementsEn: form.requirementsEn.trim() || null,
        experienceRequiredAr: form.experienceRequiredAr.trim() || null,
        experienceRequiredEn: form.experienceRequiredEn.trim() || null,
        salaryMin: form.salaryMin.trim() ? Number(form.salaryMin) : null,
        salaryMax: form.salaryMax.trim() ? Number(form.salaryMax) : null,
        salaryCurrency: form.salaryCurrency.trim() || 'EGP',
        salaryVisible: form.salaryVisible,
        applicationDeadline: form.applicationDeadline.trim()
          ? new Date(form.applicationDeadline).toISOString()
          : null,
        headcount: Number(form.headcount || 1),
        sortOrder: Number(form.sortOrder || 0),
      };

      await apiFetch('/admin/careers', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      pushToast(
        form.id
          ? isEn
            ? 'Vacancy changes saved successfully'
            : 'تم حفظ تعديلات الوظيفة بنجاح'
          : isEn
            ? 'New vacancy saved as AR & EN drafts — publish each language independently when ready'
            : 'تم حفظ الوظيفة كمسودة للنسختين العربية والإنجليزية دون نشر تلقائي',
        'success',
      );
      await onSaved();
      onClose();
    } catch (err: any) {
      pushToast(
        err?.message || (isEn ? 'Failed to save vacancy' : 'تعذر حفظ بيانات الوظيفة'),
        'error',
      );
    } finally {
      setSaving(false);
    }
  };

  const previewIsEn = editLocaleTab === 'en';
  const previewSalary = form.salaryVisible
    ? formatSalaryRangeText({
        salaryMin: form.salaryMin ? Number(form.salaryMin) : null,
        salaryMax: form.salaryMax ? Number(form.salaryMax) : null,
        salaryCurrency: form.salaryCurrency || 'EGP',
        isEn: previewIsEn,
        formatNumber,
      })
    : null;

  return (
    <NativeModal
      open={open}
      onClose={onClose}
      title={
        form.id
          ? isEn
            ? 'Edit Career Vacancy'
            : 'تعديل الوظيفة الشاغرة'
          : isEn
            ? 'Create New Career Vacancy (Draft)'
            : 'إضافة وظيفة جديدة (مسودة AR / EN)'
      }
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-bosla-line pb-3">
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant={editLocaleTab === 'ar' ? 'primary' : 'outline'}
              data-testid="job-modal-lang-ar"
              onClick={() => setEditLocaleTab('ar')}
            >
              العربية (AR)
            </Button>
            <Button
              type="button"
              size="sm"
              variant={editLocaleTab === 'en' ? 'primary' : 'outline'}
              data-testid="job-modal-lang-en"
              onClick={() => setEditLocaleTab('en')}
            >
              English (EN)
            </Button>
          </div>
          <Button
            type="button"
            size="sm"
            variant={previewMode ? 'gold' : 'outline'}
            data-testid="job-modal-preview-toggle"
            onClick={() => setPreviewMode((p) => !p)}
          >
            <Eye className="h-4 w-4" />
            {previewMode
              ? isEn
                ? 'Back to Form'
                : 'العودة للتحرير'
              : isEn
                ? `Preview (${editLocaleTab.toUpperCase()})`
                : `معاينة (${editLocaleTab.toUpperCase()})`}
          </Button>
        </div>

        {!form.id && (
          <AlertBanner tone="info">
            {isEn
              ? 'New vacancies always start unpublished (Draft) in both Arabic and English. Publish each language independently from the list when ready.'
              : 'تُنشأ الوظيفة الجديدة كمسودة لكلٍّ من العربية والإنجليزية دون نشر تلقائي، ويمكنك نشر كل لغة على حدة من قائمة الوظائف.'}
          </AlertBanner>
        )}

        {previewMode ? (
          <Card dir={previewIsEn ? 'ltr' : 'rtl'} className="p-5 space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="purple">{getWorkModeLabel(form.workMode, previewIsEn)}</Badge>
              <Badge tone="info">{getEmploymentTypeLabel(form.employmentTypeCode, previewIsEn)}</Badge>
              {(previewIsEn ? form.departmentEn : form.departmentAr) && (
                <Badge tone="neutral">{previewIsEn ? form.departmentEn : form.departmentAr}</Badge>
              )}
              {previewSalary && <Badge tone="success">{previewSalary}</Badge>}
            </div>
            <h3 className="text-xl font-extrabold text-bosla-ink flex items-center gap-2">
              <Briefcase className="h-5 w-5 text-bosla-tealText" />
              {(previewIsEn ? form.titleEn : form.titleAr) ||
                (previewIsEn ? 'Untitled English Version' : 'بدون عنوان')}
            </h3>
            {(previewIsEn ? form.locationEn : form.locationAr) && (
              <p className="flex items-center gap-1.5 text-xs text-bosla-muted">
                <MapPin className="h-3.5 w-3.5" />
                {previewIsEn ? form.locationEn : form.locationAr}
              </p>
            )}
            <div className="space-y-3 text-sm text-bosla-ink/90 whitespace-pre-line">
              <p>{(previewIsEn ? form.summaryEn : form.summaryAr) || '—'}</p>
              {(previewIsEn ? form.responsibilitiesEn : form.responsibilitiesAr) && (
                <div>
                  <p className="font-bold text-bosla-ink mb-1">
                    {previewIsEn ? 'Responsibilities' : 'المسؤوليات والمهام'}
                  </p>
                  <p>{previewIsEn ? form.responsibilitiesEn : form.responsibilitiesAr}</p>
                </div>
              )}
              {(previewIsEn ? form.requirementsEn : form.requirementsAr) && (
                <div>
                  <p className="font-bold text-bosla-ink mb-1">
                    {previewIsEn ? 'Requirements' : 'المتطلبات والمؤهلات'}
                  </p>
                  <p>{previewIsEn ? form.requirementsEn : form.requirementsAr}</p>
                </div>
              )}
              {(previewIsEn ? form.experienceRequiredEn : form.experienceRequiredAr) && (
                <p className="text-xs text-bosla-muted">
                  <strong>{previewIsEn ? 'Experience: ' : 'الخبرة المطلوبة: '}</strong>
                  {previewIsEn ? form.experienceRequiredEn : form.experienceRequiredAr}
                </p>
              )}
            </div>
          </Card>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {editLocaleTab === 'ar' ? (
              <div className="space-y-3 rounded-xl border border-bosla-line bg-bosla-deep/40 p-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field id="job-title-ar" label="المسمى الوظيفي (بالعربية)" required>
                    <input
                      id="job-title-ar"
                      data-testid="job-title-ar-input"
                      value={form.titleAr}
                      onChange={(e) => setForm({ ...form, titleAr: e.target.value })}
                      className={inputClassName}
                      placeholder="مثال: طبيب بيطري استشاري"
                      required
                    />
                  </Field>
                  <Field id="job-dept-ar" label="القسم أو التخصص (AR)">
                    <input
                      id="job-dept-ar"
                      data-testid="job-dept-ar-input"
                      value={form.departmentAr}
                      onChange={(e) => setForm({ ...form, departmentAr: e.target.value })}
                      className={inputClassName}
                      placeholder="الإنتاج الداجني / المحتوى العلمي"
                    />
                  </Field>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field id="job-loc-ar" label="الموقع (AR)">
                    <input
                      id="job-loc-ar"
                      value={form.locationAr}
                      onChange={(e) => setForm({ ...form, locationAr: e.target.value })}
                      className={inputClassName}
                    />
                  </Field>
                  <Field id="job-exp-ar" label="الخبرة المطلوبة (AR)">
                    <input
                      id="job-exp-ar"
                      data-testid="job-exp-ar-input"
                      value={form.experienceRequiredAr}
                      onChange={(e) => setForm({ ...form, experienceRequiredAr: e.target.value })}
                      className={inputClassName}
                      placeholder="3 - 5 سنوات خبرة ميدانية"
                    />
                  </Field>
                </div>
                <Field id="job-summary-ar" label="الوصف العام للوظيفة (AR)" required>
                  <textarea
                    id="job-summary-ar"
                    data-testid="job-summary-ar-input"
                    rows={3}
                    value={form.summaryAr}
                    onChange={(e) => setForm({ ...form, summaryAr: e.target.value })}
                    className={textareaClassName}
                    required
                  />
                </Field>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field id="job-resp-ar" label="المسؤوليات (AR)">
                    <textarea
                      id="job-resp-ar"
                      data-testid="job-resp-ar-input"
                      rows={3}
                      value={form.responsibilitiesAr}
                      onChange={(e) => setForm({ ...form, responsibilitiesAr: e.target.value })}
                      className={textareaClassName}
                    />
                  </Field>
                  <Field id="job-req-ar" label="المتطلبات (AR)">
                    <textarea
                      id="job-req-ar"
                      data-testid="job-req-ar-input"
                      rows={3}
                      value={form.requirementsAr}
                      onChange={(e) => setForm({ ...form, requirementsAr: e.target.value })}
                      className={textareaClassName}
                    />
                  </Field>
                </div>
              </div>
            ) : (
              <div
                dir="ltr"
                className="space-y-3 rounded-xl border border-bosla-line bg-bosla-deep/40 p-4 text-start"
              >
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field id="job-title-en" label="Job Title (English)">
                    <input
                      id="job-title-en"
                      data-testid="job-title-en-input"
                      value={form.titleEn}
                      onChange={(e) => setForm({ ...form, titleEn: e.target.value })}
                      className={inputClassName}
                      placeholder="e.g., Poultry Veterinary Advisor"
                    />
                  </Field>
                  <Field id="job-dept-en" label="Department / Track (EN)">
                    <input
                      id="job-dept-en"
                      data-testid="job-dept-en-input"
                      value={form.departmentEn}
                      onChange={(e) => setForm({ ...form, departmentEn: e.target.value })}
                      className={inputClassName}
                      placeholder="Academic Content / Operations"
                    />
                  </Field>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field id="job-loc-en" label="Location (EN)">
                    <input
                      id="job-loc-en"
                      value={form.locationEn}
                      onChange={(e) => setForm({ ...form, locationEn: e.target.value })}
                      className={inputClassName}
                    />
                  </Field>
                  <Field id="job-exp-en" label="Required Experience (EN)">
                    <input
                      id="job-exp-en"
                      value={form.experienceRequiredEn}
                      onChange={(e) => setForm({ ...form, experienceRequiredEn: e.target.value })}
                      className={inputClassName}
                      placeholder="3+ years in commercial poultry operations"
                    />
                  </Field>
                </div>
                <Field id="job-summary-en" label="Role Summary (EN)">
                  <textarea
                    id="job-summary-en"
                    data-testid="job-summary-en-input"
                    rows={3}
                    value={form.summaryEn}
                    onChange={(e) => setForm({ ...form, summaryEn: e.target.value })}
                    className={textareaClassName}
                  />
                </Field>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field id="job-resp-en" label="Responsibilities (EN)">
                    <textarea
                      id="job-resp-en"
                      rows={3}
                      value={form.responsibilitiesEn}
                      onChange={(e) => setForm({ ...form, responsibilitiesEn: e.target.value })}
                      className={textareaClassName}
                    />
                  </Field>
                  <Field id="job-req-en" label="Requirements (EN)">
                    <textarea
                      id="job-req-en"
                      rows={3}
                      value={form.requirementsEn}
                      onChange={(e) => setForm({ ...form, requirementsEn: e.target.value })}
                      className={textareaClassName}
                    />
                  </Field>
                </div>
              </div>
            )}

            {/* Shared Operational & Compensation Settings */}
            <div className="grid gap-3 sm:grid-cols-3 rounded-xl border border-bosla-line p-4">
              <Field id="job-workmode" label={isEn ? 'Work Mode' : 'نظام العمل'}>
                <select
                  id="job-workmode"
                  data-testid="job-workmode-select"
                  value={form.workMode}
                  onChange={(e) =>
                    setForm({ ...form, workMode: e.target.value as CareerWorkModeValue })
                  }
                  className={selectClassName}
                >
                  {WORK_MODE_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {isEn ? o.labelEn : o.labelAr}
                    </option>
                  ))}
                </select>
              </Field>
              <Field id="job-emptype" label={isEn ? 'Employment Type' : 'نوع التوظيف'}>
                <select
                  id="job-emptype"
                  data-testid="job-emptype-select"
                  value={form.employmentTypeCode}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      employmentTypeCode: e.target.value as CareerEmploymentTypeValue,
                    })
                  }
                  className={selectClassName}
                >
                  {EMPLOYMENT_TYPE_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {isEn ? o.labelEn : o.labelAr}
                    </option>
                  ))}
                </select>
              </Field>
              <Field id="job-deadline" label={isEn ? 'Deadline (Optional)' : 'الموعد النهائي (اختياري)'}>
                <input
                  id="job-deadline"
                  data-testid="job-deadline-input"
                  type="datetime-local"
                  dir="ltr"
                  value={form.applicationDeadline}
                  onChange={(e) => setForm({ ...form, applicationDeadline: e.target.value })}
                  className={inputClassName}
                />
              </Field>

              <Field id="job-salary-min" label={isEn ? 'Salary Min (Optional)' : 'الحد الأدنى للراتب'}>
                <input
                  id="job-salary-min"
                  type="number"
                  min={0}
                  dir="ltr"
                  value={form.salaryMin}
                  onChange={(e) => setForm({ ...form, salaryMin: e.target.value })}
                  className={inputClassName}
                />
              </Field>
              <Field id="job-salary-max" label={isEn ? 'Salary Max (Optional)' : 'الحد الأقصى للراتب'}>
                <input
                  id="job-salary-max"
                  type="number"
                  min={0}
                  dir="ltr"
                  value={form.salaryMax}
                  onChange={(e) => setForm({ ...form, salaryMax: e.target.value })}
                  className={inputClassName}
                />
              </Field>
              <Field id="job-currency" label={isEn ? 'Currency' : 'العملة'}>
                <input
                  id="job-currency"
                  dir="ltr"
                  maxLength={10}
                  value={form.salaryCurrency}
                  onChange={(e) => setForm({ ...form, salaryCurrency: e.target.value })}
                  className={inputClassName}
                />
              </Field>

              <Field id="job-slug" label={isEn ? 'Permanent Slug (Optional)' : 'الرابط الثابت (Slug اختياري)'}>
                <input
                  id="job-slug"
                  dir="ltr"
                  value={form.slug}
                  onChange={(e) => setForm({ ...form, slug: e.target.value })}
                  placeholder="poultry-vet-advisor"
                  className={inputClassName}
                />
              </Field>
              <Field id="job-headcount" label={isEn ? 'Headcount' : 'سعة التوظيف'}>
                <input
                  id="job-headcount"
                  type="number"
                  min={1}
                  max={500}
                  dir="ltr"
                  value={form.headcount}
                  onChange={(e) => setForm({ ...form, headcount: e.target.value })}
                  className={inputClassName}
                />
              </Field>
              <div className="flex items-end pb-2">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-bosla-ink cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.salaryVisible}
                    onChange={(e) => setForm({ ...form, salaryVisible: e.target.checked })}
                    className="h-4 w-4 accent-[#5E22DC]"
                  />
                  {isEn ? 'Show salary range publicly' : 'إظهار نطاق الراتب للعامة'}
                </label>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-bosla-line pt-4">
              <Button type="button" variant="outline" onClick={onClose}>
                {isEn ? 'Cancel' : 'إلغاء'}
              </Button>
              <Button
                type="submit"
                variant="primary"
                data-testid="job-save-btn"
                disabled={saving}
              >
                <Save className="h-4 w-4" />
                {saving
                  ? isEn
                    ? 'Saving...'
                    : 'جاري الحفظ...'
                  : form.id
                    ? isEn
                      ? 'Save Changes'
                      : 'حفظ التعديلات'
                    : isEn
                      ? 'Save as Bilingual Drafts'
                      : 'حفظ كمسودة (عربي وإنجليزي)'}
              </Button>
            </div>
          </form>
        )}
      </div>
    </NativeModal>
  );
}
