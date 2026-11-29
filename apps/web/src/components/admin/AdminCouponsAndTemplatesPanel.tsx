'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Award, Plus, RefreshCw, ShieldCheck, Ticket, Upload } from 'lucide-react';
import { API_BASE_URL, apiFetch, ensureCsrfToken } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useI18n } from '@/i18n/I18nProvider';
import { Badge, Button, Card, Field, inputClassName } from '@/components/ui/primitives';

interface AdminCouponsAndTemplatesPanelProps {
  courses: any[];
  paths: any[];
  diplomas: any[];
  plans: any[];
  mode?: 'all' | 'coupons' | 'templates';
}

const TARGET_TYPE_LABELS: Record<string, { ar: string; en: string }> = {
  ALL: { ar: 'جميع المنتجات والعضويات', en: 'All Products & Memberships' },
  COURSE: { ar: 'كورس محدد', en: 'Specific Course' },
  LEARNING_PATH: { ar: 'مسار تعليمي محدد', en: 'Specific Learning Path' },
  DIPLOMA: { ar: 'دبلومة محددة', en: 'Specific Diploma' },
  MEMBERSHIP_PLAN: { ar: 'باقة عضوية محددة', en: 'Specific Membership Plan' },
};

const CERT_KIND_LABELS: Record<string, { ar: string; en: string }> = {
  ATTENDANCE_COMPLETION: {
    ar: 'شهادة إتمام وحضور (Completion)',
    en: 'Completion & Attendance Certificate',
  },
  COMPETENCY: {
    ar: 'شهادة تدريب مهني وكفاءة (Professional Training)',
    en: 'Professional Training & Competency Certificate',
  },
  ACCREDITED_PROGRAM: {
    ar: 'شهادة برنامج معتمد (Accredited Program)',
    en: 'Accredited Program Certificate',
  },
};

export function AdminCouponsAndTemplatesPanel({
  courses,
  paths,
  diplomas,
  plans,
  mode = 'all',
}: AdminCouponsAndTemplatesPanelProps) {
  const { pushToast } = useAuth();
  const { isEn, pick, formatDate, formatEgp, formatNumber } = useI18n();
  const [coupons, setCoupons] = useState<any[]>([]);
  const [templates, setTemplates] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Coupon creation state
  const [code, setCode] = useState('');
  const [discountType, setDiscountType] = useState<'PERCENT' | 'FIXED'>('PERCENT');
  const [discountValue, setDiscountValue] = useState('20');
  const [maxDiscountAmount, setMaxDiscountAmount] = useState('');
  const [minOrderAmount, setMinOrderAmount] = useState('0');
  const [applicableTargetType, setApplicableTargetType] = useState<
    'ALL' | 'COURSE' | 'LEARNING_PATH' | 'DIPLOMA' | 'MEMBERSHIP_PLAN'
  >('ALL');
  const [applicableTargetId, setApplicableTargetId] = useState('');
  const [usageLimit, setUsageLimit] = useState('');
  const [perUserLimit, setPerUserLimit] = useState('1');
  const [allowSellerStacking, setAllowSellerStacking] = useState(true);
  const [validTo, setValidTo] = useState('');
  const [savingCoupon, setSavingCoupon] = useState(false);

  // Template / Accreditation configuration state
  const [tplNameAr, setTplNameAr] = useState('قالب شهادة البرنامج المعتمد الرسمي');
  const [tplKind, setTplKind] = useState<
    'ATTENDANCE_COMPLETION' | 'COMPETENCY' | 'ACCREDITED_PROGRAM'
  >('ACCREDITED_PROGRAM');
  const [tplIssuerNameAr, setTplIssuerNameAr] = useState('أكاديمية بوصلة للتدريب التطبيقي');
  const [tplIssuerTitleAr, setTplIssuerTitleAr] = useState('الإدارة الأكاديمية واعتماد البرامج');
  const [tplAccreditationEnabled, setTplAccreditationEnabled] = useState(false);
  const [tplAccreditingBodyNameAr, setTplAccreditingBodyNameAr] = useState('');
  const [tplAccreditingBodyCode, setTplAccreditingBodyCode] = useState('');
  const [tplAuthorizationRef, setTplAuthorizationRef] = useState('');
  const [tplIsDefault, setTplIsDefault] = useState(true);
  const [tplPrimaryColor, setTplPrimaryColor] = useState('#1536B5');
  const [tplAccentColor, setTplAccentColor] = useState('#4A1FB0');
  const [tplImageUrl, setTplImageUrl] = useState('');
  const [uploadingTplImage, setUploadingTplImage] = useState(false);
  const [layoutConfig, setLayoutConfig] = useState({
    recipientName: { xPercent: 50, yPercent: 45, fontSizePx: 28, color: '#0A2A8A', visible: true, align: 'center' as const },
    programTitle: { xPercent: 50, yPercent: 57, fontSizePx: 18, color: '#1E293B', visible: true, align: 'center' as const },
    issueDate: { xPercent: 25, yPercent: 78, fontSizePx: 14, color: '#334155', visible: true, align: 'center' as const },
    verificationCode: { xPercent: 75, yPercent: 78, fontSizePx: 13, color: '#334155', visible: true, align: 'center' as const },
    instructorName: { xPercent: 50, yPercent: 78, fontSizePx: 15, color: '#1E293B', visible: true, align: 'center' as const },
  });
  const [savingTemplate, setSavingTemplate] = useState(false);

  const handleUploadTemplateBg = async (file: File) => {
    setUploadingTplImage(true);
    try {
      const csrf = await ensureCsrfToken();
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch(
        `${API_BASE_URL}/instructor/media/images?filename=${encodeURIComponent(file.name)}`,
        {
          method: 'POST',
          credentials: 'include',
          headers: csrf ? { 'X-CSRF-Token': csrf } : undefined,
          body: formData,
        },
      );
      if (!res.ok) {
        throw new Error(
          isEn ? 'Unable to upload certificate template image' : 'تعذر رفع صورة قالب الشهادة',
        );
      }
      const json = await res.json();
      const uploadedUrl = json?.data?.url ?? json?.url ?? '';
      if (!uploadedUrl) {
        throw new Error(isEn ? 'No image URL returned' : 'لم يرد رابط الصورة');
      }
      setTplImageUrl(uploadedUrl);
      pushToast(
        isEn
          ? 'Official certificate template image uploaded successfully'
          : 'تم رفع صورة قالب الشهادة الرسمية بنجاح',
        'success',
      );
    } catch (err: any) {
      pushToast(
        err?.message || (isEn ? 'Unable to upload template image' : 'تعذر رفع صورة القالب'),
        'error',
      );
    } finally {
      setUploadingTplImage(false);
    }
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [couponsRes, templatesRes] = await Promise.all([
        apiFetch<any[]>('/commerce/admin/coupons').catch(() => []),
        apiFetch<any[]>('/lms/certificates/templates').catch(() => []),
      ]);
      setCoupons(Array.isArray(couponsRes) ? couponsRes : []);
      setTemplates(Array.isArray(templatesRes) ? templatesRes : []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleCreateCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim()) {
      pushToast(isEn ? 'Please enter a coupon code first.' : 'أدخل كود الكوبون أولاً.', 'error');
      return;
    }
    if (applicableTargetType !== 'ALL' && !applicableTargetId) {
      pushToast(
        isEn ? 'Please select the target item for the coupon.' : 'اختر العنصر المستهدف للكوبون.',
        'error',
      );
      return;
    }

    setSavingCoupon(true);
    try {
      const payload: Record<string, unknown> = {
        code: code.trim().toUpperCase(),
        discountType,
        discountValue: Number(discountValue),
        minOrderAmount: Number(minOrderAmount || 0),
        applicableTargetType,
        allowSellerStacking,
        perUserLimit: Number(perUserLimit || 1),
      };
      if (maxDiscountAmount.trim()) {
        payload.maxDiscountAmount = Number(maxDiscountAmount);
      }
      if (usageLimit.trim()) {
        payload.usageLimit = Number(usageLimit);
      }
      if (validTo) {
        payload.validTo = new Date(validTo).toISOString();
      }
      if (applicableTargetType === 'COURSE') {
        payload.applicableCourseId = applicableTargetId;
      } else if (applicableTargetType !== 'ALL') {
        payload.applicableTargetId = applicableTargetId;
      }

      await apiFetch('/commerce/admin/coupons', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      pushToast(
        isEn ? 'Discount coupon created successfully.' : 'تم إنشاء كوبون الخصم بنجاح.',
        'success',
      );
      setCode('');
      await loadData();
    } catch (err: any) {
      pushToast(
        err?.message || (isEn ? 'Unable to create coupon.' : 'تعذر إنشاء الكوبون.'),
        'error',
      );
    } finally {
      setSavingCoupon(false);
    }
  };

  const handleToggleCoupon = async (coupon: any) => {
    try {
      await apiFetch(`/commerce/admin/coupons/${coupon.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !coupon.isActive }),
      });
      pushToast(
        coupon.isActive
          ? isEn
            ? 'Coupon deactivated.'
            : 'تم إيقاف الكوبون.'
          : isEn
            ? 'Coupon activated.'
            : 'تم تفعيل الكوبون.',
        'success',
      );
      await loadData();
    } catch (err: any) {
      pushToast(
        err?.message || (isEn ? 'Unable to update coupon status.' : 'تعذر تحديث حالة الكوبون.'),
        'error',
      );
    }
  };

  const handleCreateTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      tplKind === 'ACCREDITED_PROGRAM' &&
      tplAccreditationEnabled &&
      (!tplAccreditingBodyNameAr.trim() || !tplAuthorizationRef.trim())
    ) {
      pushToast(
        isEn
          ? 'To enable an accredited program certificate, you must enter the accrediting body name and official authorization reference.'
          : 'لتفعيل شهادة البرنامج المعتمد يجب إدخال اسم الجهة المعتمدة ورقم/مرجع الاعتماد الحقيقي.',
        'error',
      );
      return;
    }

    setSavingTemplate(true);
    try {
      await apiFetch('/lms/certificates/templates', {
        method: 'POST',
        body: JSON.stringify({
          key: `tpl-${tplKind.toLowerCase()}-default`,
          nameAr: tplNameAr.trim(),
          headlineAr: CERT_KIND_LABELS[tplKind]?.ar || tplNameAr.trim(),
          bodyTemplateAr:
            'تشهد أكاديمية بوصلة بأن المتدرب قد استوفى متطلبات البرنامج التدريبي والتقييم المعتمد بنجاح.',
          kind: tplKind,
          primaryColor: tplPrimaryColor,
          accentColor: tplAccentColor,
          templateImageUrl: tplImageUrl.trim() || null,
          layoutConfig,
          issuerNameAr: tplIssuerNameAr.trim(),
          signatureNameAr: tplIssuerTitleAr.trim(),
          accreditationEnabled: tplKind === 'ACCREDITED_PROGRAM' ? tplAccreditationEnabled : false,
          accreditingBodyNameAr:
            tplKind === 'ACCREDITED_PROGRAM' && tplAccreditingBodyNameAr.trim()
              ? tplAccreditingBodyNameAr.trim()
              : undefined,
          accreditingBodyCode:
            tplKind === 'ACCREDITED_PROGRAM' && tplAccreditingBodyCode.trim()
              ? tplAccreditingBodyCode.trim()
              : undefined,
          authorizationRef:
            tplKind === 'ACCREDITED_PROGRAM' && tplAuthorizationRef.trim()
              ? tplAuthorizationRef.trim()
              : undefined,
          isDefault: tplIsDefault,
        }),
      });
      pushToast(
        isEn
          ? 'Certificate template and accreditation settings saved successfully.'
          : 'تم حفظ قالب الشهادة وإعدادات الاعتماد بنجاح.',
        'success',
      );
      await loadData();
    } catch (err: any) {
      pushToast(
        err?.message || (isEn ? 'Unable to save certificate template.' : 'تعذر حفظ قالب الشهادة.'),
        'error',
      );
    } finally {
      setSavingTemplate(false);
    }
  };

  const targetOptions =
    applicableTargetType === 'COURSE'
      ? courses.map((c) => ({
          id: c.id,
          label: isEn
            ? pick(c, 'title').text ||
              pick(c.publishedVersion || c.draftVersion, 'title').text ||
              c.titleAr ||
              c.publishedVersion?.titleAr ||
              c.draftVersion?.titleAr ||
              c.slug
            : c.titleAr,
        }))
      : applicableTargetType === 'LEARNING_PATH'
        ? paths.map((p) => ({
            id: p.id,
            label: isEn ? pick(p, 'title').text || p.titleAr : p.titleAr,
          }))
        : applicableTargetType === 'DIPLOMA'
          ? diplomas.map((d) => ({
              id: d.id,
              label: isEn ? pick(d, 'title').text || d.titleAr : d.titleAr,
            }))
          : applicableTargetType === 'MEMBERSHIP_PLAN'
            ? plans.map((pl) => ({
                id: pl.id,
                label: isEn ? pick(pl, 'name').text || pl.nameAr : pl.nameAr,
              }))
            : [];

  return (
    <div className="space-y-6" data-testid="admin-coupons-templates-panel">
      {/* Discount Coupons Management (4.C) */}
      {(mode === 'all' || mode === 'coupons') && (
      <Card className="p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-bosla-ink flex items-center gap-2">
              <Ticket className="h-5 w-5 text-bosla-gold" />
              {isEn
                ? `Discount Coupons & Promotions (${formatNumber(coupons.length)})`
                : `إدارة كوبونات الخصم والعروض الترويجية (${coupons.length})`}
            </h2>
            <p className="text-xs text-bosla-muted mt-1">
              {isEn
                ? 'Create and manage discount codes for individual courses, paths, diplomas, and membership plans with usage limits and stacking rules.'
                : 'إنشاء وإدارة أكواد الخصم للكورسات الفردية، المسارات، الدبلومات، وباقات العضوية مع ضبط حدود الاستخدام وقواعد الدمج.'}
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={() => void loadData()} disabled={loading}>
            <RefreshCw className="h-3.5 w-3.5" />
            {isEn ? 'Refresh' : 'تحديث'}
          </Button>
        </div>

        <form
          onSubmit={handleCreateCoupon}
          className="grid gap-3 rounded-xl border border-bosla-line bg-bosla-surfaceAlt/40 p-4 md:grid-cols-4"
        >
          <Field label={isEn ? 'Coupon Code' : 'كود الكوبون'}>
            <input
              dir="ltr"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="BOSLA25"
              className={inputClassName}
              required
            />
          </Field>

          <Field label={isEn ? 'Discount Type' : 'نوع الخصم'}>
            <select
              value={discountType}
              onChange={(e) => setDiscountType(e.target.value as 'PERCENT' | 'FIXED')}
              className={inputClassName}
            >
              <option value="PERCENT">{isEn ? 'Percentage (%)' : 'نسبة مئوية (%)'}</option>
              <option value="FIXED">{isEn ? 'Fixed Amount (EGP)' : 'مبلغ ثابت (ج.م)'}</option>
            </select>
          </Field>

          <Field
            label={
              discountType === 'PERCENT'
                ? isEn
                  ? 'Discount Percentage (%)'
                  : 'نسبة الخصم (%)'
                : isEn
                  ? 'Discount Amount (EGP)'
                  : 'قيمة الخصم (ج.م)'
            }
          >
            <input
              type="number"
              min={1}
              max={discountType === 'PERCENT' ? 100 : 100000}
              value={discountValue}
              onChange={(e) => setDiscountValue(e.target.value)}
              className={inputClassName}
              required
            />
          </Field>

          <Field label={isEn ? 'Max Discount Cap (EGP - optional)' : 'الحد الأقصى للخصم (ج.م - اختياري)'}>
            <input
              type="number"
              min={1}
              value={maxDiscountAmount}
              onChange={(e) => setMaxDiscountAmount(e.target.value)}
              placeholder={isEn ? 'No cap' : 'بدون سقف'}
              className={inputClassName}
            />
          </Field>

          <Field label={isEn ? 'Coupon Applicability Scope' : 'نطاق تطبيق الكوبون'}>
            <select
              value={applicableTargetType}
              onChange={(e) => {
                setApplicableTargetType(e.target.value as any);
                setApplicableTargetId('');
              }}
              className={inputClassName}
            >
              <option value="ALL">
                {isEn ? TARGET_TYPE_LABELS.ALL.en : TARGET_TYPE_LABELS.ALL.ar}
              </option>
              <option value="COURSE">
                {isEn ? TARGET_TYPE_LABELS.COURSE.en : TARGET_TYPE_LABELS.COURSE.ar}
              </option>
              <option value="LEARNING_PATH">
                {isEn ? TARGET_TYPE_LABELS.LEARNING_PATH.en : TARGET_TYPE_LABELS.LEARNING_PATH.ar}
              </option>
              <option value="DIPLOMA">
                {isEn ? TARGET_TYPE_LABELS.DIPLOMA.en : TARGET_TYPE_LABELS.DIPLOMA.ar}
              </option>
              <option value="MEMBERSHIP_PLAN">
                {isEn
                  ? TARGET_TYPE_LABELS.MEMBERSHIP_PLAN.en
                  : TARGET_TYPE_LABELS.MEMBERSHIP_PLAN.ar}
              </option>
            </select>
          </Field>

          {applicableTargetType !== 'ALL' && (
            <Field label={isEn ? 'Target Item' : 'العنصر المستهدف'}>
              <select
                value={applicableTargetId}
                onChange={(e) => setApplicableTargetId(e.target.value)}
                className={inputClassName}
                required
              >
                <option value="">{isEn ? '-- Select Item --' : '-- اختر العنصر --'}</option>
                {targetOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </Field>
          )}

          <Field label={isEn ? 'Minimum Order Amount (EGP)' : 'الحد الأدنى للطلب (ج.م)'}>
            <input
              type="number"
              min={0}
              value={minOrderAmount}
              onChange={(e) => setMinOrderAmount(e.target.value)}
              className={inputClassName}
            />
          </Field>

          <Field label={isEn ? 'Total Usage Limit (optional)' : 'إجمالي مرات الاستخدام (اختياري)'}>
            <input
              type="number"
              min={1}
              value={usageLimit}
              onChange={(e) => setUsageLimit(e.target.value)}
              placeholder={isEn ? 'Unlimited' : 'غير محدود'}
              className={inputClassName}
            />
          </Field>

          <Field label={isEn ? 'Per-Learner Usage Limit' : 'حد الاستخدام لكل متعلم'}>
            <input
              type="number"
              min={1}
              value={perUserLimit}
              onChange={(e) => setPerUserLimit(e.target.value)}
              className={inputClassName}
              required
            />
          </Field>

          <Field label={isEn ? 'Expiration Date (optional)' : 'تاريخ انتهاء الصلاحية (اختياري)'}>
            <input
              type="datetime-local"
              value={validTo}
              onChange={(e) => setValidTo(e.target.value)}
              className={inputClassName}
            />
          </Field>

          <div className="flex items-end pb-2">
            <label className="flex items-center gap-2 text-xs font-bold text-bosla-ink cursor-pointer">
              <input
                type="checkbox"
                checked={allowSellerStacking}
                onChange={(e) => setAllowSellerStacking(e.target.checked)}
              />
              {isEn
                ? 'Allow stacking with sale price'
                : 'السماح بالدمج مع سعر العرض (Sale Price)'}
            </label>
          </div>

          <div className="flex items-end">
            <Button type="submit" variant="gold" size="sm" disabled={savingCoupon}>
              <Plus className="h-4 w-4" />
              {savingCoupon
                ? isEn
                  ? 'Creating...'
                  : 'جاري الإنشاء...'
                : isEn
                  ? 'Create Coupon'
                  : 'إنشاء الكوبون'}
            </Button>
          </div>
        </form>

        <div className="space-y-2 text-xs">
          {coupons.length === 0 ? (
            <p className="text-bosla-muted">
              {isEn ? 'No discount coupons registered yet.' : 'لا توجد كوبونات خصم مسجلة حالياً.'}
            </p>
          ) : (
            coupons.map((coupon) => {
              const targetMeta = TARGET_TYPE_LABELS[coupon.applicableTargetType || 'ALL'];
              return (
                <div
                  key={coupon.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-bosla-line p-3"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <code dir="ltr" className="font-extrabold text-sm text-bosla-ink">
                        {coupon.code}
                      </code>
                      <Badge tone={coupon.isActive ? 'success' : 'danger'}>
                        {coupon.isActive ? (isEn ? 'Active' : 'نشط') : isEn ? 'Inactive' : 'موقوف'}
                      </Badge>
                      <Badge tone="purple">
                        {coupon.discountType === 'PERCENT'
                          ? isEn
                            ? `${Number(coupon.discountValue)}% OFF`
                            : `خصم ${Number(coupon.discountValue)}%`
                          : isEn
                            ? `${formatEgp(Number(coupon.discountValue))} OFF`
                            : `خصم ${formatEgp(Number(coupon.discountValue))}`}
                      </Badge>
                      <Badge tone="neutral">
                        {targetMeta
                          ? isEn
                            ? targetMeta.en
                            : targetMeta.ar
                          : coupon.applicableTargetType}
                      </Badge>
                    </div>
                    <p className="text-bosla-muted">
                      {isEn
                        ? `Usage: ${coupon.usedCount} / ${coupon.usageLimit ?? '∞'} • Per learner: ${coupon.perUserLimit ?? 1} • Sale stacking: ${coupon.allowSellerStacking ? 'Allowed' : 'Not allowed'}${coupon.validTo ? ` • Expires: ${formatDate(coupon.validTo)}` : ''}`
                        : `الاستخدام: ${coupon.usedCount} / ${coupon.usageLimit ?? '∞'} • لكل متعلم: ${coupon.perUserLimit ?? 1} • الدمج مع العروض: ${coupon.allowSellerStacking ? 'مسموح' : 'غير مسموح'}${coupon.validTo ? ` • ينتهي: ${formatDate(coupon.validTo)}` : ''}`}
                    </p>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void handleToggleCoupon(coupon)}
                  >
                    {coupon.isActive
                      ? isEn
                        ? 'Deactivate Coupon'
                        : 'إيقاف الكوبون'
                      : isEn
                        ? 'Activate Coupon'
                        : 'تفعيل الكوبون'}
                  </Button>
                </div>
              );
            })
          )}
        </div>
      </Card>
      )}

      {/* Certificate Templates & Accredited Program Governance (Section 5) */}
      {(mode === 'all' || mode === 'templates') && (
      <Card className="p-6 space-y-5">
        <div>
          <h2 className="text-lg font-extrabold text-bosla-ink flex items-center gap-2">
            <Award className="h-5 w-5 text-bosla-gold" />
            {isEn
              ? `3 Certificate Templates & Accredited Program Governance (${formatNumber(templates.length)})`
              : `قوالب الشهادات الثلاث وحوكمة البرامج المعتمدة (${templates.length})`}
          </h2>
          <p className="text-xs text-bosla-muted mt-1">
            {isEn
              ? 'The platform supports 3 certificate tiers: Attendance & Completion, Professional Training & Competency, and Accredited Program. Issuing an Accredited Program certificate is blocked unless accreditation is enabled with a real accrediting body name and authorization reference.'
              : 'تدعم المنصة 3 أنواع من الشهادات: شهادة إتمام وحضور، شهادة تدريب مهني وكفاءة، وشهادة برنامج معتمد. يُحظر إصدار شهادة برنامج معتمد إلا عند تفعيل الاعتماد وإدخال اسم الجهة المانحة ورقم التفويض الرسمي الحقيقي.'}
          </p>
        </div>

        <form
          onSubmit={handleCreateTemplate}
          className="grid gap-3 rounded-xl border border-bosla-line bg-bosla-surfaceAlt/40 p-4 md:grid-cols-3"
        >
          <Field label={isEn ? 'Template Name (Arabic)' : 'اسم القالب (عربي)'}>
            <input
              value={tplNameAr}
              onChange={(e) => setTplNameAr(e.target.value)}
              className={inputClassName}
              required
            />
          </Field>

          <Field label={isEn ? 'Certificate Type' : 'نوع الشهادة'}>
            <select
              value={tplKind}
              onChange={(e) => setTplKind(e.target.value as any)}
              className={inputClassName}
            >
              <option value="ATTENDANCE_COMPLETION">
                {isEn
                  ? 'Attendance & Completion Certificate'
                  : 'شهادة إتمام وحضور (Completion Certificate)'}
              </option>
              <option value="COMPETENCY">
                {isEn
                  ? 'Professional Training & Competency Certificate'
                  : 'شهادة تدريب مهني وكفاءة (Professional Training)'}
              </option>
              <option value="ACCREDITED_PROGRAM">
                {isEn
                  ? 'Accredited Program Certificate'
                  : 'شهادة برنامج معتمد (Accredited Program)'}
              </option>
            </select>
          </Field>

          <Field label={isEn ? 'Issuing Organization (Arabic)' : 'الجهة المُصدِرة (عربي)'}>
            <input
              value={tplIssuerNameAr}
              onChange={(e) => setTplIssuerNameAr(e.target.value)}
              className={inputClassName}
              required
            />
          </Field>

          <Field label={isEn ? 'Signatory Title' : 'المسمى الوظيفي للمُوقِّع'}>
            <input
              value={tplIssuerTitleAr}
              onChange={(e) => setTplIssuerTitleAr(e.target.value)}
              className={inputClassName}
              required
            />
          </Field>

          {tplKind === 'ACCREDITED_PROGRAM' && (
            <>
              <div className="flex items-end pb-2">
                <label className="flex items-center gap-2 text-xs font-bold text-bosla-ink cursor-pointer">
                  <input
                    type="checkbox"
                    checked={tplAccreditationEnabled}
                    onChange={(e) => setTplAccreditationEnabled(e.target.checked)}
                  />
                  {isEn
                    ? 'Enable official issuance for this accredited program'
                    : 'تفعيل إصدار هذا البرنامج المعتمد رسمياً'}
                </label>
              </div>

              <Field
                label={
                  isEn
                    ? 'Official Accrediting Body Name (required when enabled)'
                    : 'اسم الجهة المعتمدة الرسمية (إلزامي عند التفعيل)'
                }
              >
                <input
                  value={tplAccreditingBodyNameAr}
                  onChange={(e) => setTplAccreditingBodyNameAr(e.target.value)}
                  placeholder={
                    isEn
                      ? 'e.g. General Syndicate of Veterinarians / Accrediting Body'
                      : 'مثال: النقابة العامة للأطباء البيطريين / جهة الاعتماد'
                  }
                  className={inputClassName}
                />
              </Field>

              <Field
                label={
                  isEn
                    ? 'Accrediting Body Code (optional)'
                    : 'كود الجهة المعتمدة (اختياري)'
                }
              >
                <input
                  dir="ltr"
                  value={tplAccreditingBodyCode}
                  onChange={(e) => setTplAccreditingBodyCode(e.target.value)}
                  placeholder="ACC-BODY-CODE"
                  className={inputClassName}
                />
              </Field>

              <Field
                label={
                  isEn
                    ? 'Official Authorization / Accreditation Ref (required when enabled)'
                    : 'رقم/مرجع التفويض والاعتماد الرسمي (إلزامي عند التفعيل)'
                }
              >
                <input
                  dir="ltr"
                  value={tplAuthorizationRef}
                  onChange={(e) => setTplAuthorizationRef(e.target.value)}
                  placeholder="AUTH-REF-2026"
                  className={inputClassName}
                />
              </Field>
            </>
          )}

          <Field label={isEn ? 'Primary & Accent Colors' : 'اللون الأساسي والتمييزي'}>
            <div className="flex items-center gap-2">
              <input type="color" value={tplPrimaryColor} onChange={(e) => setTplPrimaryColor(e.target.value)} className="h-10 w-12 rounded-lg border border-bosla-line bg-transparent p-1 cursor-pointer" />
              <input type="color" value={tplAccentColor} onChange={(e) => setTplAccentColor(e.target.value)} className="h-10 w-12 rounded-lg border border-bosla-line bg-transparent p-1 cursor-pointer" />
            </div>
          </Field>

          <Field
            label={
              isEn
                ? 'Official Template Background Image (PNG/JPG/WEBP)'
                : 'صورة القالب الرسمية (PNG/JPG/WEBP)'
            }
          >
            <div className="flex flex-wrap items-center gap-2">
              <input
                dir="ltr"
                value={tplImageUrl}
                onChange={(e) => setTplImageUrl(e.target.value)}
                placeholder="/api/v1/media/images/..."
                className={`${inputClassName} flex-1`}
              />
              <label className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#8CA2FF]/30 bg-[#0B1440] px-3 text-xs font-bold text-[#EEF0FF] hover:border-[#8CA2FF] cursor-pointer">
                <Upload className="h-3.5 w-3.5" />
                {uploadingTplImage
                  ? isEn
                    ? 'Uploading...'
                    : 'جاري الرفع...'
                  : isEn
                    ? 'Upload Image'
                    : 'رفع صورة'}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleUploadTemplateBg(f);
                  }}
                />
              </label>
            </div>
          </Field>

          <div className="md:col-span-3 rounded-xl border border-[#8CA2FF]/20 bg-[#070D2B]/70 p-4 space-y-3">
            <p className="text-xs font-bold text-[#EEF0FF]">
              {isEn
                ? 'Field Positions & Font Sizes (X% / Y% / Size)'
                : 'مواضع الحقول ودرجة الخط (X% / Y% / Size)'}
            </p>
            <div className="grid gap-3 md:grid-cols-5 text-xs">
              {(
                [
                  ['recipientName', isEn ? 'Learner Name' : 'اسم المتدرب'],
                  ['programTitle', isEn ? 'Course / Path Title' : 'اسم الكورس / المسار'],
                  ['issueDate', isEn ? 'Issue Date' : 'تاريخ الإصدار'],
                  ['verificationCode', isEn ? 'Verification Code' : 'كود التحقق'],
                  ['instructorName', isEn ? 'Instructor / Signature' : 'اسم المدرب / التوقيع'],
                ] as const
              ).map(([fieldKey, label]) => {
                const cfg = layoutConfig[fieldKey];
                return (
                  <div key={fieldKey} className="rounded-lg border border-[#8CA2FF]/15 p-2.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-1 font-bold text-[#EEF0FF]">
                      <span>{label}</span>
                      <input
                        type="checkbox"
                        checked={cfg.visible}
                        onChange={(e) =>
                          setLayoutConfig((prev) => ({
                            ...prev,
                            [fieldKey]: { ...prev[fieldKey], visible: e.target.checked },
                          }))
                        }
                      />
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        title="X%"
                        value={cfg.xPercent}
                        onChange={(e) =>
                          setLayoutConfig((prev) => ({
                            ...prev,
                            [fieldKey]: { ...prev[fieldKey], xPercent: Number(e.target.value || 0) },
                          }))
                        }
                        className="rounded border border-[#8CA2FF]/20 bg-[#050A24] px-1.5 py-1 text-[11px]"
                      />
                      <input
                        type="number"
                        min={0}
                        max={100}
                        title="Y%"
                        value={cfg.yPercent}
                        onChange={(e) =>
                          setLayoutConfig((prev) => ({
                            ...prev,
                            [fieldKey]: { ...prev[fieldKey], yPercent: Number(e.target.value || 0) },
                          }))
                        }
                        className="rounded border border-[#8CA2FF]/20 bg-[#050A24] px-1.5 py-1 text-[11px]"
                      />
                      <input
                        type="number"
                        min={10}
                        max={64}
                        title="px"
                        value={cfg.fontSizePx}
                        onChange={(e) =>
                          setLayoutConfig((prev) => ({
                            ...prev,
                            [fieldKey]: { ...prev[fieldKey], fontSizePx: Number(e.target.value || 14) },
                          }))
                        }
                        className="rounded border border-[#8CA2FF]/20 bg-[#050A24] px-1.5 py-1 text-[11px]"
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Live Preview Canvas */}
            <div
              className="relative mx-auto w-full max-w-2xl overflow-hidden rounded-xl border border-[#8CA2FF]/30 bg-white text-[#0F172A] shadow-lg"
              style={{ aspectRatio: '1.414 / 1' }}
            >
              {tplImageUrl ? (
                <img
                  src={tplImageUrl}
                  alt={isEn ? 'Certificate Template' : 'قالب الشهادة'}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div
                  className="h-full w-full p-6 flex flex-col justify-between"
                  style={{
                    border: `8px solid ${tplPrimaryColor}`,
                    background: `linear-gradient(135deg, #ffffff 0%, #f4f7fc 100%)`,
                  }}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold" style={{ color: tplPrimaryColor }}>
                      {isEn ? 'BOSLA Academy' : 'أكاديمية بوصلة'}
                    </span>
                    <span className="rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                      {isEn
                        ? 'Guideline Preview (Upload official final image)'
                        : 'معاينة استرشادية (ارفع الصورة الرسمية النهائية)'}
                    </span>
                  </div>
                </div>
              )}

              {layoutConfig.recipientName.visible && (
                <div
                  style={{
                    position: 'absolute',
                    left: `${layoutConfig.recipientName.xPercent}%`,
                    top: `${layoutConfig.recipientName.yPercent}%`,
                    transform: 'translate(-50%, -50%)',
                    fontSize: `${Math.max(12, Math.round(layoutConfig.recipientName.fontSizePx * 0.72))}px`,
                    color: layoutConfig.recipientName.color,
                    fontWeight: 800,
                  }}
                >
                  {isEn ? 'Dr. Ahmed Mohamed Al-Otaibi' : 'د. أحمد محمد العتيبي'}
                </div>
              )}
              {layoutConfig.programTitle.visible && (
                <div
                  style={{
                    position: 'absolute',
                    left: `${layoutConfig.programTitle.xPercent}%`,
                    top: `${layoutConfig.programTitle.yPercent}%`,
                    transform: 'translate(-50%, -50%)',
                    fontSize: `${Math.max(10, Math.round(layoutConfig.programTitle.fontSizePx * 0.72))}px`,
                    color: layoutConfig.programTitle.color,
                    fontWeight: 700,
                  }}
                >
                  {CERT_KIND_LABELS[tplKind]
                    ? isEn
                      ? CERT_KIND_LABELS[tplKind].en
                      : CERT_KIND_LABELS[tplKind].ar
                    : tplNameAr}
                </div>
              )}
              {layoutConfig.issueDate.visible && (
                <div
                  style={{
                    position: 'absolute',
                    left: `${layoutConfig.issueDate.xPercent}%`,
                    top: `${layoutConfig.issueDate.yPercent}%`,
                    transform: 'translate(-50%, -50%)',
                    fontSize: `${Math.max(9, Math.round(layoutConfig.issueDate.fontSizePx * 0.72))}px`,
                    color: layoutConfig.issueDate.color,
                    fontWeight: 600,
                  }}
                >
                  2026-11-25
                </div>
              )}
              {layoutConfig.instructorName.visible && (
                <div
                  style={{
                    position: 'absolute',
                    left: `${layoutConfig.instructorName.xPercent}%`,
                    top: `${layoutConfig.instructorName.yPercent}%`,
                    transform: 'translate(-50%, -50%)',
                    fontSize: `${Math.max(9, Math.round(layoutConfig.instructorName.fontSizePx * 0.72))}px`,
                    color: layoutConfig.instructorName.color,
                    fontWeight: 600,
                  }}
                >
                  {tplIssuerTitleAr}
                </div>
              )}
              {layoutConfig.verificationCode.visible && (
                <div
                  dir="ltr"
                  style={{
                    position: 'absolute',
                    left: `${layoutConfig.verificationCode.xPercent}%`,
                    top: `${layoutConfig.verificationCode.yPercent}%`,
                    transform: 'translate(-50%, -50%)',
                    fontSize: `${Math.max(9, Math.round(layoutConfig.verificationCode.fontSizePx * 0.72))}px`,
                    color: layoutConfig.verificationCode.color,
                    fontWeight: 700,
                  }}
                >
                  BOSLA-2026-PREVIEW
                </div>
              )}
            </div>
          </div>

          <div className="flex items-end pb-2">
            <label className="flex items-center gap-2 text-xs font-bold text-bosla-ink cursor-pointer">
              <input
                type="checkbox"
                checked={tplIsDefault}
                onChange={(e) => setTplIsDefault(e.target.checked)}
              />
              {isEn ? 'Set as default template for this tier' : 'تعيين كقالب افتراضي لهذا النوع'}
            </label>
          </div>

          <div className="flex items-end">
            <Button type="submit" variant="gold" size="sm" disabled={savingTemplate}>
              <ShieldCheck className="h-4 w-4" />
              {savingTemplate
                ? isEn
                  ? 'Saving...'
                  : 'جاري الحفظ...'
                : isEn
                  ? 'Save Certificate Template'
                  : 'حفظ قالب الشهادة'}
            </Button>
          </div>
        </form>

        <div className="space-y-2 text-xs">
          {templates.map((tpl) => {
            const certKindMeta = CERT_KIND_LABELS[tpl.kind];
            return (
              <div
                key={tpl.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-bosla-line p-3"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-extrabold text-bosla-ink">
                      {isEn ? pick(tpl, 'name').text || tpl.nameAr : tpl.nameAr}
                    </span>
                    <Badge
                      tone={
                        tpl.kind === 'ACCREDITED_PROGRAM'
                          ? 'success'
                          : tpl.kind === 'COMPETENCY'
                            ? 'purple'
                            : 'neutral'
                      }
                    >
                      {certKindMeta
                        ? isEn
                          ? certKindMeta.en
                          : certKindMeta.ar
                        : tpl.kind}
                    </Badge>
                    {tpl.isDefault && (
                      <Badge tone="success">{isEn ? 'Default' : 'افتراضي'}</Badge>
                    )}
                    {tpl.kind === 'ACCREDITED_PROGRAM' && (
                      <Badge tone={tpl.accreditationEnabled ? 'success' : 'warning'}>
                        {tpl.accreditationEnabled
                          ? isEn
                            ? 'Accreditation Enabled'
                            : 'الاعتماد مفعّل'
                          : isEn
                            ? 'Accreditation Disabled by Default'
                            : 'الاعتماد معطّل افتراضياً'}
                      </Badge>
                    )}
                  </div>
                  <p className="text-bosla-muted">
                    {isEn
                      ? `Issuer: ${tpl.issuerNameAr} (${tpl.issuerTitleAr})${tpl.accreditingBodyNameAr ? ` • Accrediting Body: ${tpl.accreditingBodyNameAr} (${tpl.authorizationRef || 'No reference'})` : ''}`
                      : `الجهة المصدرة: ${tpl.issuerNameAr} (${tpl.issuerTitleAr})${tpl.accreditingBodyNameAr ? ` • جهة الاعتماد: ${tpl.accreditingBodyNameAr} (${tpl.authorizationRef || 'بدون مرجع'})` : ''}`}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </Card>
      )}
    </div>
  );
}
