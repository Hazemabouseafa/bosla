'use client';

import { editorCourseTitle } from '@/lib/course-title';
import { TextInput } from '@/components/ui/FormControls';
import React, { useEffect, useState } from 'react';
import { CreditCard, FileEdit } from 'lucide-react';
import { slugifyTitle } from '@bosla/shared';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useI18n } from '@/i18n/I18nProvider';
import { Button, Field, NativeModal, inputClassName } from '@/components/ui/primitives';

export function AdminMembershipPlanModal({
  open,
  plan,
  onClose,
  allCourses,
  paths,
  diplomas,
  onSaved,
}: {
  open: boolean;
  plan: any | null;
  onClose: () => void;
  allCourses: any[];
  paths: any[];
  diplomas: any[];
  onSaved: () => Promise<void> | void;
}) {
  const { pushToast } = useAuth();
  const { isEn, formatNumber, pick } = useI18n();
  const [nameAr, setNameAr] = useState('');
  const [slug, setSlug] = useState('');
  const [slugManual, setSlugManual] = useState(false);
  const [interval, setInterval] = useState<'MONTHLY' | 'QUARTERLY' | 'ANNUAL'>('MONTHLY');
  const [descriptionAr, setDescriptionAr] = useState('');
  const [priceEgp, setPriceEgp] = useState(490);
  const [compareAtPriceEgp, setCompareAtPriceEgp] = useState<string>('');
  const [discountLabelAr, setDiscountLabelAr] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [isVisible, setIsVisible] = useState(true);
  const [entitlementMode, setEntitlementMode] = useState<'FOLLOW_LATEST_PLAN' | 'SNAPSHOT_ON_SUBSCRIBE'>('FOLLOW_LATEST_PLAN');
  const [courseIds, setCourseIds] = useState<string[]>([]);
  const [pathIds, setPathIds] = useState<string[]>([]);
  const [diplomaIds, setDiplomaIds] = useState<string[]>([]);
  const [saveError, setSaveError] = useState('');
  useEffect(() => { setSaveError(''); }, [open, plan]);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (plan) {
      const rev = plan.revisions?.[0];
      setNameAr(plan.nameAr || '');
      setSlug(plan.slug || '');
      setSlugManual(true);
      setInterval(plan.interval || 'MONTHLY');
      setDescriptionAr(plan.descriptionAr || '');
      setPriceEgp(Math.round((plan.priceCents || 0) / 100));
      setCompareAtPriceEgp(
        plan.compareAtPriceCents ? String(Math.round(plan.compareAtPriceCents / 100)) : '',
      );
      setDiscountLabelAr(plan.discountLabelAr || '');
      setIsActive(Boolean(plan.isActive ?? true));
      setIsVisible(Boolean(plan.isVisible ?? true));
      setEntitlementMode(rev?.entitlementMode || 'FOLLOW_LATEST_PLAN');
      setCourseIds((rev?.courses ?? []).map((c: any) => c.courseId));
      setPathIds((rev?.learningPaths ?? []).map((p: any) => p.learningPathId));
      setDiplomaIds((rev?.diplomas ?? []).map((d: any) => d.diplomaId));
    } else {
      setNameAr('');
      setSlug('');
      setSlugManual(false);
      setInterval('MONTHLY');
      setDescriptionAr('وصول كامل للمكتبة التدريبية المحددة طوال فترة العضوية.');
      setPriceEgp(490);
      setCompareAtPriceEgp('');
      setDiscountLabelAr('');
      setIsActive(true);
      setIsVisible(true);
      setEntitlementMode('FOLLOW_LATEST_PLAN');
      setCourseIds([]);
      setPathIds([]);
      setDiplomaIds([]);
    }
  }, [open, plan]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveError('');
    if (descriptionAr.trim().length < 5) {
      setSaveError(isEn ? 'Use at least five characters in the description.' : 'اكتب وصفًا للباقة من ٥ أحرف على الأقل.');
      pushToast(isEn ? 'Enter a clear plan description' : 'أدخل وصفاً واضحاً للباقة', 'error');
      return;
    }
    setSubmitting(true);
    const finalSlug = (slug.trim() || slugifyTitle(nameAr, 'plan')).toLowerCase();
    try {
      const payload = {
        slug: finalSlug,
        interval,
        nameAr: nameAr.trim(),
        descriptionAr: descriptionAr.trim(),
        priceCents: Math.max(0, Math.round(Number(priceEgp) * 100)),
        compareAtPriceCents: compareAtPriceEgp.trim()
          ? Math.max(0, Math.round(Number(compareAtPriceEgp) * 100))
          : null,
        discountLabelAr: discountLabelAr.trim() || null,
        isActive,
        isVisible,
        sortOrder: plan?.sortOrder ?? 0,
        entitlementMode,
        courseIds,
        learningPathIds: pathIds,
        diplomaIds,
        notesAr: plan ? 'تحديث من لوحة الإدارة' : 'إنشاء باقة عضوية جديدة',
      };

      if (plan) {
        await apiFetch(`/admin/membership-plans/${plan.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        pushToast(
          isEn
            ? 'Membership pricing and contents updated (new revision created)'
            : 'تم تحديث سعر ومحتوى العضوية بنسخة جديدة',
          'success',
        );
      } else {
        await apiFetch('/admin/membership-plans', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        pushToast(isEn ? 'Membership plan created successfully' : 'تم إنشاء باقة العضوية بنجاح', 'success');
      }
      onClose();
      await onSaved();
    } catch (err: any) {
      const message = err?.errors?.[0]?.message || err?.message ||
        (isEn ? 'Unable to save this plan. Check the fields and retry.' : 'تعذر حفظ الباقة. راجع البيانات وحاول مرة أخرى.');
      setSaveError(message);
      pushToast(message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <NativeModal
      open={open}
      onClose={onClose}
      title={
        plan
          ? isEn
            ? `Edit Plan: ${pick(plan, 'name').text}`
            : `تعديل باقة: ${plan.nameAr}`
          : isEn
            ? 'Add New Membership Plan'
            : 'إضافة باقة عضوية جديدة'
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field id="pl-name" label={isEn ? 'Plan Name (AR)' : 'اسم الباقة'} required>
            <TextInput
              id="pl-name"
              value={nameAr}
              onChange={(e) => {
                const v = e.target.value;
                setNameAr(v);
                if (!slugManual) setSlug(slugifyTitle(v, 'plan'));
              }}
              placeholder={isEn ? 'e.g. Annual Gold Plan' : 'مثال: الباقة الذهبية السنوية'}
              required
            />
          </Field>
          <Field id="pl-interval" label={isEn ? 'Billing Interval' : 'دورة الفوترة'}>
            <select
              id="pl-interval"
              className={inputClassName}
              value={interval}
              onChange={(e) => setInterval(e.target.value as any)}
            >
              <option value="MONTHLY">{isEn ? 'Monthly Plan' : 'باقة شهرية'}</option>
              <option value="QUARTERLY">{isEn ? 'Quarterly Plan' : 'باقة ربع سنوية'}</option>
              <option value="ANNUAL">{isEn ? 'Annual Plan' : 'باقة سنوية'}</option>
            </select>
          </Field>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <Field id="pl-price" label={isEn ? 'Price (EGP)' : 'السعر بالجنيه المصري'} required>
            <TextInput
              id="pl-price"
              type="number"
              min={0}
              value={priceEgp}
              onChange={(e) => setPriceEgp(Number(e.target.value))}
              required
            />
          </Field>
          <Field id="pl-compare" label={isEn ? 'Compare-at Price (Optional)' : 'السعر قبل الخصم (اختياري)'}>
            <TextInput
              id="pl-compare"
              type="number"
              min={0}
              value={compareAtPriceEgp}
              onChange={(e) => setCompareAtPriceEgp(e.target.value)}
            />
          </Field>
          <Field id="pl-badge" label={isEn ? 'Highlight Badge (Optional)' : 'شارة تمييز (اختياري)'}>
            <TextInput
              id="pl-badge"
              value={discountLabelAr}
              onChange={(e) => setDiscountLabelAr(e.target.value)}
              placeholder={isEn ? 'Best Value' : 'الأكثر توفيراً'}
            />
          </Field>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field id="pl-slug" label={isEn ? 'URL Slug' : 'الرابط المختصر'} required>
            <TextInput
              id="pl-slug"
              dir="ltr"
              value={slug}
              onChange={(e) => {
                setSlugManual(true);
                setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'));
              }}
              required
            />
          </Field>
          <Field
            id="pl-mode"
            label={isEn ? 'Existing Subscribers Entitlement Mode' : 'تحديث المحتوى للمشتركين الحاليين'}
          >
            <select
              id="pl-mode"
              className={inputClassName}
              value={entitlementMode}
              onChange={(e) => setEntitlementMode(e.target.value as any)}
            >
              <option value="FOLLOW_LATEST_PLAN">
                {isEn
                  ? 'Subscribers receive newly added courses'
                  : 'يحصل المشتركون على الكورسات المضافة حديثاً'}
              </option>
              <option value="SNAPSHOT_ON_SUBSCRIBE">
                {isEn
                  ? 'Subscribers retain snapshot from subscribe time'
                  : 'يحتفظ كل مشترك بمحتوى وقت الاشتراك فقط'}
              </option>
            </select>
          </Field>
        </div>

        <Field id="pl-desc" label={isEn ? 'Plan Description (AR)' : 'وصف الباقة'} required>
          <textarea
            id="pl-desc"
            rows={2}
            className={inputClassName}
            value={descriptionAr}
            onChange={(e) => setDescriptionAr(e.target.value)}
            required
          />
        </Field>

        <div className="grid gap-2 sm:grid-cols-2 text-xs">
          <label className="flex items-center gap-2 rounded-xl border border-bosla-line p-2.5 font-bold cursor-pointer">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="h-4 w-4 accent-bosla-primary"
            />
            {isEn ? 'Available for subscription' : 'باقة متاحة للاشتراك حالياً'}
          </label>
          <label className="flex items-center gap-2 rounded-xl border border-bosla-line p-2.5 font-bold cursor-pointer">
            <input
              type="checkbox"
              checked={isVisible}
              onChange={(e) => setIsVisible(e.target.checked)}
              className="h-4 w-4 accent-bosla-primary"
            />
            {isEn ? 'Visible on public pricing page' : 'ظاهرة في صفحة الأسعار للجمهور'}
          </label>
        </div>

        <div className="space-y-3 max-h-60 overflow-y-auto border border-[#22307A] rounded-xl p-3 text-sm bg-[#0B1440]">
          <div className="space-y-1.5">
            <p className="font-extrabold text-[#8CA2FF]">
              {isEn
                ? `Included Courses (${formatNumber(courseIds.length)}):`
                : `الكورسات المشمولة (${formatNumber(courseIds.length)}):`}
            </p>
            {allCourses.map((c) => (
              <label key={c.id} className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={courseIds.includes(c.id)}
                  onChange={(e) =>
                    setCourseIds((prev) =>
                      e.target.checked ? [...prev, c.id] : prev.filter((id) => id !== c.id),
                    )
                  }
                  className="h-4 w-4 accent-bosla-primary"
                />
                <span>
                  {editorCourseTitle(c, isEn ? 'en' : 'ar')}
                </span>
              </label>
            ))}
          </div>

          {paths.length > 0 && (
            <div className="space-y-1.5 border-t border-[#22307A] pt-2.5">
              <p className="font-extrabold text-[#8CA2FF]">
                {isEn
                  ? `Included Learning Paths (${formatNumber(pathIds.length)}):`
                  : `المسارات التعليمية المشمولة (${formatNumber(pathIds.length)}):`}
              </p>
              {paths.map((p) => (
                <label key={p.id} className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pathIds.includes(p.id)}
                    onChange={(e) =>
                      setPathIds((prev) =>
                        e.target.checked ? [...prev, p.id] : prev.filter((id) => id !== p.id),
                      )
                    }
                    className="h-4 w-4 accent-bosla-primary"
                  />
                  <span>{pick(p, 'title').text}</span>
                </label>
              ))}
            </div>
          )}

          {diplomas.length > 0 && (
            <div className="space-y-1.5 border-t border-[#22307A] pt-2.5">
              <p className="font-extrabold text-[#8CA2FF]">
                {isEn
                  ? `Included Diplomas (${formatNumber(diplomaIds.length)}):`
                  : `الدبلومات المشمولة (${formatNumber(diplomaIds.length)}):`}
              </p>
              {diplomas.map((d) => (
                <label key={d.id} className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={diplomaIds.includes(d.id)}
                    onChange={(e) =>
                      setDiplomaIds((prev) =>
                        e.target.checked ? [...prev, d.id] : prev.filter((id) => id !== d.id),
                      )
                    }
                    className="h-4 w-4 accent-bosla-primary"
                  />
                  <span>{pick(d, 'title').text}</span>
                </label>
              ))}
            </div>
          )}
        </div>

        {saveError && <p role="alert" className="text-sm font-semibold text-bosla-danger">{saveError}</p>}
        <Button type="submit" variant="primary" className="w-full" disabled={submitting}>
          <CreditCard className="h-4 w-4" />
          {submitting
            ? isEn
              ? 'Saving...'
              : 'جاري الحفظ...'
            : plan
              ? isEn
                ? 'Save & Issue New Plan Version'
                : 'حفظ التغييرات وإصدار نسخة خطة جديدة'
              : isEn
                ? 'Create Membership Plan'
                : 'إنشاء باقة العضوية'}
        </Button>
      </form>
    </NativeModal>
  );
}

export function AdminCmsPageModal({
  page,
  onClose,
  onSaved,
}: {
  page: any | null;
  onClose: () => void;
  onSaved: () => Promise<void> | void;
}) {
  const { pushToast } = useAuth();
  const { isEn, pick } = useI18n();
  const [titleAr, setTitleAr] = useState('');
  const [seoTitleAr, setSeoTitleAr] = useState('');
  const [seoDescriptionAr, setSeoDescriptionAr] = useState('');
  const [bodyAr, setBodyAr] = useState('');
  const [isPublished, setIsPublished] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!page) return;
    setTitleAr(page.titleAr || '');
    setSeoTitleAr(page.seoTitleAr || '');
    setSeoDescriptionAr(page.seoDescriptionAr || '');
    const secBody =
      page.sections && typeof page.sections === 'object' && !Array.isArray(page.sections)
        ? (page.sections as Record<string, unknown>).bodyAr
        : undefined;
    setBodyAr(typeof secBody === 'string' ? secBody : page.bodyAr || '');
    setIsPublished(Boolean(page.isPublished ?? true));
  }, [page]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!page) return;
    setSubmitting(true);
    try {
      const nextSections =
        page.sections && typeof page.sections === 'object' && !Array.isArray(page.sections)
          ? { ...(page.sections as Record<string, unknown>), bodyAr: bodyAr.trim() }
          : bodyAr.trim()
            ? { bodyAr: bodyAr.trim() }
            : (page.sections ?? []);
      await apiFetch(`/admin/cms/pages/${page.slug}`, {
        method: 'PUT',
        body: JSON.stringify({
          titleAr: titleAr.trim(),
          seoTitleAr: seoTitleAr.trim() || null,
          seoDescriptionAr: seoDescriptionAr.trim() || null,
          sections: nextSections,
          isPublished,
        }),
      });
      pushToast(isEn ? 'Page updated successfully' : 'تم تحديث بيانات الصفحة بنجاح', 'success');
      onClose();
      await onSaved();
    } catch (err: any) {
      pushToast(err?.message || (isEn ? 'Unable to save page updates' : 'تعذر حفظ تعديلات الصفحة'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <NativeModal
      open={Boolean(page)}
      onClose={onClose}
      title={
        page
          ? isEn
            ? `Edit Page: ${pick(page, 'title').text}`
            : `تعديل الصفحة: ${page.titleAr}`
          : isEn
            ? 'Edit Page'
            : 'تعديل الصفحة'
      }
    >
      {page && (
        <form onSubmit={handleSave} className="space-y-4">
          <Field id="pg-title" label={isEn ? 'Main Page Title' : 'عنوان الصفحة الرئيسي'} required>
            <TextInput
              id="pg-title"
              value={titleAr}
              onChange={(e) => setTitleAr(e.target.value)}
              required
            />
          </Field>
          <Field id="pg-seo-t" label={isEn ? 'SEO Meta Title' : 'عنوان الظهور في محركات البحث'}>
            <TextInput
              id="pg-seo-t"
              value={seoTitleAr}
              onChange={(e) => setSeoTitleAr(e.target.value)}
            />
          </Field>
          <Field id="pg-seo-d" label={isEn ? 'SEO Meta Description' : 'وصف الصفحة التعريفي'}>
            <textarea
              id="pg-seo-d"
              rows={3}
              className={inputClassName}
              value={seoDescriptionAr}
              onChange={(e) => setSeoDescriptionAr(e.target.value)}
            />
          </Field>
          <Field id="pg-body-ar" label={isEn ? 'Main Page Body Content' : 'المحتوى النصي الرئيسي للصفحة'}>
            <textarea
              id="pg-body-ar"
              rows={5}
              className={inputClassName}
              value={bodyAr}
              onChange={(e) => setBodyAr(e.target.value)}
            />
          </Field>
          <label className="flex items-center gap-2 text-sm font-bold text-bosla-ink cursor-pointer">
            <input
              type="checkbox"
              checked={isPublished}
              onChange={(e) => setIsPublished(e.target.checked)}
              className="h-4 w-4 accent-bosla-primary"
            />
            {isEn ? 'Publish and show page to visitors' : 'نشر الصفحة وإظهارها للزوار'}
          </label>
          <Button type="submit" variant="primary" className="w-full" disabled={submitting}>
            <FileEdit className="h-4 w-4" />
            {submitting
              ? isEn
                ? 'Saving...'
                : 'جاري الحفظ...'
              : isEn
                ? 'Save Changes'
                : 'حفظ التغييرات'}
          </Button>
        </form>
      )}
    </NativeModal>
  );
}
