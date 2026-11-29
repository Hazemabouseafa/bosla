'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bell,
  Building2,
  Eye,
  EyeOff,
  HelpCircle,
  MessageSquareQuote,
  Plus,
  Save,
  Send,
  Settings,
  Star,
  Trash2,
} from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useI18n } from '@/i18n/I18nProvider';
import { Badge, Button, Card, Field, inputClassName } from '@/components/ui/primitives';
import { AdminAppearanceSettingsCard } from './AdminAppearanceSettingsCard';

/**
 * Unified Admin Full-Control CMS, SiteSettings, Student Reviews Moderation & Broadcast Notifications Panel
 */
export function AdminCmsSettingsPanel({ courses }: { courses: any[] }) {
  const { pushToast } = useAuth();
  const { isEn, pick, formatNumber } = useI18n();
  const isEnRef = useRef(isEn);
  isEnRef.current = isEn;
  const [collections, setCollections] = useState<{
    testimonials: any[];
    partners: any[];
    faqs: any[];
    settings: Record<string, any>;
  }>({ testimonials: [], partners: [], faqs: [], settings: {} });
  const [reviews, setReviews] = useState<any[]>([]);

  // SiteSetting: platform form
  const [siteNameAr, setSiteNameAr] = useState('أكاديمية بوصلة');
  const [sloganAr, setSloganAr] = useState('من الطالب إلى المدير');
  const [whatsappNumber, setWhatsappNumber] = useState('201001226683');
  const [supportEmail, setSupportEmail] = useState('support@boslaagri.com');
  const [facebookUrl, setFacebookUrl] = useState('');
  const [instagramUrl, setInstagramUrl] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);

  // SiteSetting: video_watermark policy
  const [wmEnabled, setWmEnabled] = useState(true);
  const [wmOpacity, setWmOpacity] = useState(0.22);
  const [wmInterval, setWmInterval] = useState(10);
  const [wmShowPhone, setWmShowPhone] = useState(true);
  const [wmShowCode, setWmShowCode] = useState(true);
  const [savingWm, setSavingWm] = useState(false);

  // Broadcast notification state
  const [audience, setAudience] = useState<'ALL_ACTIVE' | 'STUDENTS' | 'INSTRUCTORS' | 'COURSE_ENROLLED'>('ALL_ACTIVE');
  const [broadcastCourseId, setBroadcastCourseId] = useState('');
  const [broadcastTitle, setBroadcastTitle] = useState('');
  const [broadcastBody, setBroadcastBody] = useState('');
  const [broadcastUrl, setBroadcastUrl] = useState('/courses');
  const [sendingBroadcast, setSendingBroadcast] = useState(false);

  // Quick Add Testimonial / Partner / FAQ
  const [tName, setTName] = useState('');
  const [tRole, setTRole] = useState('');
  const [tQuote, setTQuote] = useState('');

  const [pName, setPName] = useState('');
  const [pDesc, setPDesc] = useState('');

  const [fQ, setFQ] = useState('');
  const [fA, setFA] = useState('');

  const loadData = useCallback(async () => {
    try {
      const [col, revs] = await Promise.all([
        apiFetch<any>('/admin/cms/collections'),
        apiFetch<any[]>('/admin/reviews'),
      ]);
      setCollections({
        testimonials: col?.testimonials || [],
        partners: col?.partners || [],
        faqs: col?.faqs || [],
        settings: col?.settings || {},
      });
      setReviews(Array.isArray(revs) ? revs : []);

      const plat = col?.settings?.platform;
      if (plat) {
        if (plat.siteNameAr) setSiteNameAr(plat.siteNameAr);
        if (plat.sloganAr) setSloganAr(plat.sloganAr);
        if (plat.whatsappNumber) setWhatsappNumber(plat.whatsappNumber);
        if (plat.supportEmail) setSupportEmail(plat.supportEmail);
        if (plat.socialLinks?.facebook) setFacebookUrl(plat.socialLinks.facebook);
        if (plat.socialLinks?.instagram) setInstagramUrl(plat.socialLinks.instagram);
      }
      const wm = col?.settings?.video_watermark;
      if (wm && typeof wm === 'object') {
        if (typeof wm.enabled === 'boolean') setWmEnabled(wm.enabled);
        if (typeof wm.opacity === 'number') setWmOpacity(wm.opacity);
        if (typeof wm.moveIntervalSeconds === 'number') setWmInterval(wm.moveIntervalSeconds);
        if (typeof wm.showMaskedPhone === 'boolean') setWmShowPhone(wm.showMaskedPhone);
        if (typeof wm.showUserCode === 'boolean') setWmShowCode(wm.showUserCode);
      }
    } catch (err: any) {
      pushToast(
        err?.message ||
          (isEnRef.current
            ? 'Unable to load platform settings and CMS content'
            : 'تعذر تحميل إعدادات المنصة ومحتوى CMS'),
        'error',
      );
    }
  }, [pushToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (!broadcastCourseId && courses.length > 0) {
      setBroadcastCourseId(courses[0].id);
    }
  }, [courses, broadcastCourseId]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const currentPlat = collections.settings?.platform || {};
      await apiFetch('/admin/settings/platform', {
        method: 'PUT',
        body: JSON.stringify({
          value: {
            ...currentPlat,
            siteNameAr: siteNameAr.trim(),
            sloganAr: sloganAr.trim(),
            whatsappNumber: whatsappNumber.trim(),
            supportEmail: supportEmail.trim(),
            socialLinks: {
              ...(currentPlat.socialLinks || {}),
              facebook: facebookUrl.trim(),
              instagram: instagramUrl.trim(),
              whatsapp: whatsappNumber.trim()
                ? `https://wa.me/${whatsappNumber.trim().replace(/\D/g, '')}`
                : currentPlat.socialLinks?.whatsapp || '',
            },
          },
        }),
      });
      pushToast(
        isEn ? 'General platform settings saved successfully' : 'تم حفظ إعدادات المنصة العامة بنجاح',
        'success',
      );
      await loadData();
    } catch (err: any) {
      pushToast(err?.message || (isEn ? 'Unable to save settings' : 'تعذر حفظ الإعدادات'), 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSaveWatermarkPolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingWm(true);
    try {
      await apiFetch('/admin/settings/video_watermark', {
        method: 'PUT',
        body: JSON.stringify({
          value: {
            enabled: wmEnabled,
            opacity: Number(wmOpacity),
            moveIntervalSeconds: Number(wmInterval),
            showMaskedPhone: wmShowPhone,
            showUserCode: wmShowCode,
          },
        }),
      });
      pushToast(
        isEn
          ? 'Video watermark policy updated successfully'
          : 'تم تحديث سياسة العلامة المائية الشخصية للفيديو',
        'success',
      );
      await loadData();
    } catch (err: any) {
      pushToast(
        err?.message || (isEn ? 'Unable to save watermark policy' : 'تعذر حفظ سياسة العلامة المائية'),
        'error',
      );
    } finally {
      setSavingWm(false);
    }
  };

  const handleBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    setSendingBroadcast(true);
    try {
      const res = await apiFetch<{ recipientsCount: number }>('/admin/notifications/broadcast', {
        method: 'POST',
        body: JSON.stringify({
          audience,
          courseId: audience === 'COURSE_ENROLLED' ? broadcastCourseId : undefined,
          titleAr: broadcastTitle.trim(),
          bodyAr: broadcastBody.trim(),
          actionUrl: broadcastUrl.trim() || '/courses',
        }),
      });
      pushToast(
        isEn
          ? `Broadcast notification sent to ${formatNumber(res.recipientsCount)} users successfully`
          : `تم إرسال الإشعار الجماعي إلى ${res.recipientsCount} مستخدم بنجاح`,
        'success',
      );
      setBroadcastTitle('');
      setBroadcastBody('');
    } catch (err: any) {
      pushToast(
        err?.message || (isEn ? 'Unable to send notification' : 'تعذر إرسال الإشعار'),
        'error',
      );
    } finally {
      setSendingBroadcast(false);
    }
  };

  const handleToggleReview = async (rev: any) => {
    try {
      await apiFetch(`/admin/reviews/${rev.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isPublished: !rev.isPublished }),
      });
      pushToast(
        !rev.isPublished
          ? isEn
            ? 'Review published to visitors'
            : 'تم إظهار التقييم للزوار'
          : isEn
            ? 'Review hidden'
            : 'تم إخفاء التقييم',
        'info',
      );
      await loadData();
    } catch (err: any) {
      pushToast(err?.message || (isEn ? 'Unable to update' : 'تعذر التحديث'), 'error');
    }
  };

  const handleDeleteReview = async (id: string) => {
    try {
      await apiFetch(`/admin/reviews/${id}`, { method: 'DELETE' });
      pushToast(isEn ? 'Review deleted' : 'تم حذف التقييم', 'info');
      await loadData();
    } catch (err: any) {
      pushToast(err?.message || (isEn ? 'Unable to delete' : 'تعذر الحذف'), 'error');
    }
  };

  const handleAddTestimonial = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/admin/cms/testimonials', {
        method: 'POST',
        body: JSON.stringify({
          studentNameAr: tName.trim(),
          roleTitleAr: tRole.trim(),
          quoteAr: tQuote.trim(),
          rating: 5,
          isPublished: true,
        }),
      });
      setTName('');
      setTRole('');
      setTQuote('');
      pushToast(
        isEn ? 'Testimonial added to homepage' : 'تمت إضافة الشهادة لصفحة الرئيسية',
        'success',
      );
      await loadData();
    } catch (err: any) {
      pushToast(err?.message || (isEn ? 'Unable to add' : 'تعذر الإضافة'), 'error');
    }
  };

  const handleAddPartner = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/admin/cms/partners', {
        method: 'POST',
        body: JSON.stringify({
          nameAr: pName.trim(),
          descriptionAr: pDesc.trim() || null,
          isPublished: true,
        }),
      });
      setPName('');
      setPDesc('');
      pushToast(isEn ? 'Partner added successfully' : 'تمت إضافة الشريك', 'success');
      await loadData();
    } catch (err: any) {
      pushToast(err?.message || (isEn ? 'Unable to add' : 'تعذر الإضافة'), 'error');
    }
  };

  const handleAddFaq = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/admin/cms/faqs', {
        method: 'POST',
        body: JSON.stringify({
          questionAr: fQ.trim(),
          answerAr: fA.trim(),
          isPublished: true,
        }),
      });
      setFQ('');
      setFA('');
      pushToast(isEn ? 'FAQ added successfully' : 'تمت إضافة السؤال الشائع', 'success');
      await loadData();
    } catch (err: any) {
      pushToast(err?.message || (isEn ? 'Unable to add' : 'تعذر الإضافة'), 'error');
    }
  };

  return (
    <div className="space-y-8">
      <AdminAppearanceSettingsCard />

      {/* Platform Global Settings & Broadcast Notifications */}
      <div className="grid gap-6 lg:grid-cols-2 items-stretch">
        <Card className="p-6 flex flex-col justify-between gap-4 border-[#8CA2FF]/18">
          <div className="space-y-4">
            <h2 className="text-base sm:text-lg font-bold text-[#EEF0FF] flex items-center gap-2 border-b border-[#8CA2FF]/15 pb-3">
              <Settings className="h-5 w-5 text-[#8CA2FF]" />
              {isEn ? 'General Platform & Contact Settings' : 'إعدادات المنصة والتواصل العامة'}
            </h2>
            <form onSubmit={handleSaveSettings} className="space-y-3.5">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field id="set-name" label={isEn ? 'Academy Name' : 'اسم الأكاديمية'}>
                <input
                  id="set-name"
                  className={inputClassName}
                  value={siteNameAr}
                  onChange={(e) => setSiteNameAr(e.target.value)}
                />
              </Field>
              <Field id="set-slogan" label={isEn ? 'Tagline / Slogan' : 'الشعار التعريفي'}>
                <input
                  id="set-slogan"
                  className={inputClassName}
                  value={sloganAr}
                  onChange={(e) => setSloganAr(e.target.value)}
                />
              </Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field id="set-wa" label={isEn ? 'Official WhatsApp Number' : 'رقم واتساب الرسمي'}>
                <input
                  id="set-wa"
                  dir="ltr"
                  className={inputClassName}
                  value={whatsappNumber}
                  onChange={(e) => setWhatsappNumber(e.target.value)}
                />
              </Field>
              <Field id="set-email" label={isEn ? 'Support Email' : 'بريد الدعم الفني'}>
                <input
                  id="set-email"
                  dir="ltr"
                  className={inputClassName}
                  value={supportEmail}
                  onChange={(e) => setSupportEmail(e.target.value)}
                />
              </Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field id="set-fb" label={isEn ? 'Facebook URL' : 'رابط فيسبوك'}>
                <input
                  id="set-fb"
                  dir="ltr"
                  className={inputClassName}
                  value={facebookUrl}
                  onChange={(e) => setFacebookUrl(e.target.value)}
                />
              </Field>
              <Field id="set-ig" label={isEn ? 'Instagram URL' : 'رابط إنستغرام'}>
                <input
                  id="set-ig"
                  dir="ltr"
                  className={inputClassName}
                  value={instagramUrl}
                  onChange={(e) => setInstagramUrl(e.target.value)}
                />
              </Field>
            </div>
            <Button type="submit" variant="primary" size="sm" disabled={savingSettings}>
              <Save className="h-4 w-4" />
              {savingSettings
                ? isEn
                  ? 'Saving...'
                  : 'جاري الحفظ...'
                : isEn
                  ? 'Save Platform Settings'
                  : 'حفظ إعدادات المنصة'}
            </Button>
            </form>

            <form
              onSubmit={handleSaveWatermarkPolicy}
              className="space-y-3 border-t border-[#8CA2FF]/15 pt-4 mt-4"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-extrabold text-[#EEF0FF]">
                  {isEn
                    ? 'Dynamic Video Player Watermark Policy'
                    : 'سياسة العلامة المائية المتحركة على مشغّل الفيديو'}
                </h3>
                <Badge tone={wmEnabled ? 'success' : 'neutral'}>
                  {wmEnabled ? (isEn ? 'Enabled' : 'مفعّلة') : isEn ? 'Disabled' : 'معطّلة'}
                </Badge>
              </div>
              <p className="text-xs text-[#A9B1E0]">
                {isEn
                  ? 'Displays a moving overlay with the learner name and masked phone over video playback (normal and fullscreen) to deter screen recording without exposing sensitive data.'
                  : 'تُظهر طبقة مرئية متحركة باسم المتدرب ورقمه المقنّع فوق الفيديو (في الوضع العادي وملء الشاشة) للحد من تصوير الشاشة دون كشف أي بيانات سرية.'}
              </p>
              <div className="flex flex-wrap gap-4 text-xs text-[#EEF0FF]">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={wmEnabled}
                    onChange={(e) => setWmEnabled(e.target.checked)}
                  />
                  <span>{isEn ? 'Enable Watermark' : 'تفعيل العلامة المائية'}</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={wmShowPhone}
                    onChange={(e) => setWmShowPhone(e.target.checked)}
                  />
                  <span>{isEn ? 'Show last 4 digits of phone' : 'إظهار آخر 4 أرقام من الهاتف'}</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={wmShowCode}
                    onChange={(e) => setWmShowCode(e.target.checked)}
                  />
                  <span>{isEn ? 'Show learner short code' : 'إظهار كود المتدرب المختصر'}</span>
                </label>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field
                  id="wm-opacity"
                  label={isEn ? 'Opacity (0.08 - 0.55)' : 'درجة الشفافية (0.08 - 0.55)'}
                >
                  <input
                    id="wm-opacity"
                    type="number"
                    step="0.02"
                    min={0.08}
                    max={0.55}
                    dir="ltr"
                    className={inputClassName}
                    value={wmOpacity}
                    onChange={(e) => setWmOpacity(Number(e.target.value))}
                  />
                </Field>
                <Field
                  id="wm-interval"
                  label={isEn ? 'Reposition Interval (seconds)' : 'فترة تغيير الموضع (بالثواني)'}
                >
                  <input
                    id="wm-interval"
                    type="number"
                    min={4}
                    max={60}
                    dir="ltr"
                    className={inputClassName}
                    value={wmInterval}
                    onChange={(e) => setWmInterval(Number(e.target.value))}
                  />
                </Field>
              </div>
              <Button type="submit" variant="outline" size="sm" disabled={savingWm}>
                <Save className="h-4 w-4" />
                {savingWm
                  ? isEn
                    ? 'Saving...'
                    : 'جاري الحفظ...'
                  : isEn
                    ? 'Save Watermark Policy'
                    : 'حفظ سياسة العلامة المائية'}
              </Button>
            </form>
          </div>
        </Card>

        <Card className="p-6 flex flex-col justify-between gap-4 border-[#8CA2FF]/18">
          <div className="space-y-4">
            <h2 className="text-base sm:text-lg font-bold text-[#EEF0FF] flex items-center gap-2 border-b border-[#8CA2FF]/15 pb-3">
              <Bell className="h-5 w-5 text-[#F5B94A]" />
              {isEn ? 'Send Direct Broadcast Notification' : 'إرسال إشعار جماعي مباشر'}
            </h2>
            <form onSubmit={handleBroadcast} className="space-y-3.5">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field id="bc-aud" label={isEn ? 'Target Audience' : 'الفئة المستهدفة'}>
                <select
                  id="bc-aud"
                  className={inputClassName}
                  value={audience}
                  onChange={(e) => setAudience(e.target.value as any)}
                >
                  <option value="ALL_ACTIVE">
                    {isEn ? 'All Active Accounts' : 'جميع الحسابات النشطة'}
                  </option>
                  <option value="STUDENTS">{isEn ? 'Students Only' : 'الطلاب فقط'}</option>
                  <option value="INSTRUCTORS">{isEn ? 'Instructors Only' : 'المدربون فقط'}</option>
                  <option value="COURSE_ENROLLED">
                    {isEn ? 'Enrolled in Specific Course' : 'طلاب كورس محدد'}
                  </option>
                </select>
              </Field>
              <Field id="bc-url" label={isEn ? 'Action Redirect URL' : 'رابط التوجيه عند النقر'}>
                <input
                  id="bc-url"
                  dir="ltr"
                  className={inputClassName}
                  value={broadcastUrl}
                  onChange={(e) => setBroadcastUrl(e.target.value)}
                />
              </Field>
            </div>

            {audience === 'COURSE_ENROLLED' && (
              <Field id="bc-course" label={isEn ? 'Select Course' : 'اختر الكورس'}>
                <select
                  id="bc-course"
                  className={inputClassName}
                  value={broadcastCourseId}
                  onChange={(e) => setBroadcastCourseId(e.target.value)}
                >
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {isEn
                        ? pick(c.publishedVersion || c.draftVersion, 'title').text ||
                          c.publishedVersion?.titleAr ||
                          c.draftVersion?.titleAr ||
                          c.slug
                        : c.publishedVersion?.titleAr || c.draftVersion?.titleAr || c.slug}
                    </option>
                  ))}
                </select>
              </Field>
            )}

            <Field id="bc-title" label={isEn ? 'Notification Title' : 'عنوان الإشعار'} required>
              <input
                id="bc-title"
                className={inputClassName}
                value={broadcastTitle}
                onChange={(e) => setBroadcastTitle(e.target.value)}
                placeholder={isEn ? 'e.g. New Practical Track Launch' : 'مثال: افتتاح مسار عملي جديد'}
                required
              />
            </Field>
            <Field id="bc-body" label={isEn ? 'Message Body' : 'نص الرسالة'} required>
              <textarea
                id="bc-body"
                rows={2}
                className={inputClassName}
                value={broadcastBody}
                onChange={(e) => setBroadcastBody(e.target.value)}
                required
              />
            </Field>
            <Button type="submit" variant="gold" size="sm" disabled={sendingBroadcast}>
              <Send className="h-4 w-4" />
              {sendingBroadcast
                ? isEn
                  ? 'Sending...'
                  : 'جاري الإرسال...'
                : isEn
                  ? 'Send Notification Now'
                  : 'إرسال الإشعار الآن'}
            </Button>
            </form>
          </div>
        </Card>
      </div>

      {/* Course Reviews Moderation */}
      <Card className="p-6 space-y-4">
        <h2 className="text-lg font-extrabold text-[#EEF0FF] flex items-center gap-2">
          <Star className="h-5 w-5 text-[#F5B94A]" />
          {isEn
            ? `Course Reviews Moderation (${formatNumber(reviews.length)})`
            : `إدارة ومراجعة تقييمات الكورسات (${reviews.length})`}
        </h2>
        {reviews.length === 0 ? (
          <p className="text-xs text-[#A9B1E0]">
            {isEn ? 'No student reviews recorded yet.' : 'لا توجد تقييمات طلابية مسجلة حتى الآن.'}
          </p>
        ) : (
          <div className="space-y-2.5 text-xs">
            {reviews.map((rev) => (
              <div
                key={rev.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#22307A] bg-[#0B1440] p-3.5"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-extrabold text-[#EEF0FF]">{rev.user?.fullName}</span>
                    <Badge tone="warning">{rev.rating} / 5 ★</Badge>
                    <Badge tone={rev.isPublished ? 'success' : 'neutral'}>
                      {rev.isPublished ? (isEn ? 'Visible' : 'ظاهر') : isEn ? 'Hidden' : 'مخفي'}
                    </Badge>
                  </div>
                  <p className="text-[#8CA2FF]">
                    {isEn
                      ? pick(rev.course?.publishedVersion || rev.course?.draftVersion, 'title').text ||
                        rev.course?.publishedVersion?.titleAr ||
                        rev.course?.draftVersion?.titleAr ||
                        rev.course?.slug
                      : rev.course?.publishedVersion?.titleAr ||
                        rev.course?.draftVersion?.titleAr ||
                        rev.course?.slug}
                  </p>
                  {rev.commentAr && <p className="text-[#A9B1E0]">{rev.commentAr}</p>}
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void handleToggleReview(rev)}
                  >
                    {rev.isPublished ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    {rev.isPublished ? (isEn ? 'Hide' : 'إخفاء') : isEn ? 'Show' : 'إظهار'}
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    aria-label={isEn ? 'Delete review' : 'حذف التقييم'}
                    onClick={() => void handleDeleteReview(rev.id)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Testimonials, Partners & FAQs CRUD */}
      <div className="grid gap-6 lg:grid-cols-3 items-start">
        {/* Testimonials */}
        <Card className="p-5 space-y-4">
          <h3 className="text-base font-extrabold text-[#EEF0FF] flex items-center gap-2">
            <MessageSquareQuote className="h-4 w-4 text-[#8CA2FF]" />
            {isEn
              ? `Student Testimonials (${formatNumber(collections.testimonials.length)})`
              : `آراء وتجارب الطلاب (${collections.testimonials.length})`}
          </h3>
          <form onSubmit={handleAddTestimonial} className="space-y-2.5 text-xs">
            <input
              aria-label={isEn ? 'Student name in testimonial' : 'اسم الطالب في التوصية'}
              className={inputClassName}
              placeholder={isEn ? 'Student name' : 'اسم الطالب'}
              value={tName}
              onChange={(e) => setTName(e.target.value)}
              required
            />
            <input
              aria-label={isEn ? 'Role or job title' : 'الصفة أو الوظيفة'}
              className={inputClassName}
              placeholder={isEn ? 'e.g. Dairy Farm Manager' : 'مثال: مدير مزرعة ألبان'}
              value={tRole}
              onChange={(e) => setTRole(e.target.value)}
              required
            />
            <textarea
              aria-label={isEn ? 'Testimonial quote' : 'نص التجربة'}
              rows={2}
              className={inputClassName}
              placeholder={isEn ? 'Student quote about the academy...' : 'اقتباس الطالب حول المنصة...'}
              value={tQuote}
              onChange={(e) => setTQuote(e.target.value)}
              required
            />
            <Button type="submit" variant="outline" size="sm" className="w-full">
              <Plus className="h-3.5 w-3.5" />
              {isEn ? 'Add Testimonial' : 'إضافة رأي طالب'}
            </Button>
          </form>
          <div className="space-y-2 text-xs max-h-56 overflow-y-auto">
            {collections.testimonials.map((item) => {
              const displayName = isEn
                ? pick(item, 'studentName').text || item.studentNameAr
                : item.studentNameAr;
              const displayQuote = isEn
                ? pick(item, 'quote').text || item.quoteAr
                : item.quoteAr;
              return (
                <div
                  key={item.id}
                  className="rounded-lg border border-[#22307A] bg-[#0B1440] p-2.5 flex items-start justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-[#EEF0FF]">{displayName}</p>
                    <p className="text-[#A9B1E0] line-clamp-2">{displayQuote}</p>
                  </div>
                  <button
                    type="button"
                    aria-label={
                      isEn ? `Delete testimonial by ${displayName}` : `حذف رأي ${item.studentNameAr}`
                    }
                    onClick={() =>
                      void apiFetch(`/admin/cms/testimonials/${item.id}`, { method: 'DELETE' }).then(
                        loadData,
                      )
                    }
                    className="text-[#FF9CAA] p-1 hover:bg-[#18266E] rounded cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </Card>

        {/* Partners */}
        <Card className="p-5 space-y-4">
          <h3 className="text-base font-extrabold text-[#EEF0FF] flex items-center gap-2">
            <Building2 className="h-4 w-4 text-[#8CA2FF]" />
            {isEn
              ? `Success Partners (${formatNumber(collections.partners.length)})`
              : `شركاء النجاح (${collections.partners.length})`}
          </h3>
          <form onSubmit={handleAddPartner} className="space-y-2.5 text-xs">
            <input
              aria-label={isEn ? 'Partner name' : 'اسم الشريك'}
              className={inputClassName}
              placeholder={isEn ? 'Company or organization name' : 'اسم الشركة أو المؤسسة'}
              value={pName}
              onChange={(e) => setPName(e.target.value)}
              required
            />
            <input
              aria-label={isEn ? 'Partnership description' : 'وصف الشراكة'}
              className={inputClassName}
              placeholder={isEn ? 'Short description (optional)' : 'وصف مختصر (اختياري)'}
              value={pDesc}
              onChange={(e) => setPDesc(e.target.value)}
            />
            <Button type="submit" variant="outline" size="sm" className="w-full">
              <Plus className="h-3.5 w-3.5" />
              {isEn ? 'Add Partner' : 'إضافة شريك'}
            </Button>
          </form>
          <div className="space-y-2 text-xs max-h-56 overflow-y-auto">
            {collections.partners.map((p) => {
              const displayName = isEn ? pick(p, 'name').text || p.nameAr : p.nameAr;
              const displayDesc = isEn
                ? pick(p, 'description').text || p.descriptionAr
                : p.descriptionAr;
              return (
                <div
                  key={p.id}
                  className="rounded-lg border border-[#22307A] bg-[#0B1440] p-2.5 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-[#EEF0FF]">{displayName}</p>
                    {displayDesc && <p className="text-[#A9B1E0] truncate">{displayDesc}</p>}
                  </div>
                  <button
                    type="button"
                    aria-label={isEn ? `Delete partner ${displayName}` : `حذف شريك ${p.nameAr}`}
                    onClick={() =>
                      void apiFetch(`/admin/cms/partners/${p.id}`, { method: 'DELETE' }).then(loadData)
                    }
                    className="text-[#FF9CAA] p-1 hover:bg-[#18266E] rounded cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </Card>

        {/* FAQs */}
        <Card className="p-5 space-y-4">
          <h3 className="text-base font-extrabold text-[#EEF0FF] flex items-center gap-2">
            <HelpCircle className="h-4 w-4 text-[#8CA2FF]" />
            {isEn
              ? `Frequently Asked Questions (${formatNumber(collections.faqs.length)})`
              : `الأسئلة الشائعة (${collections.faqs.length})`}
          </h3>
          <form onSubmit={handleAddFaq} className="space-y-2.5 text-xs">
            <input
              aria-label={isEn ? 'FAQ question' : 'السؤال الشائع'}
              className={inputClassName}
              placeholder={isEn ? 'Question...' : 'السؤال...'}
              value={fQ}
              onChange={(e) => setFQ(e.target.value)}
              required
            />
            <textarea
              aria-label={isEn ? 'FAQ answer' : 'الإجابة'}
              rows={2}
              className={inputClassName}
              placeholder={isEn ? 'Clear answer for students...' : 'الإجابة الواضحة للطالب...'}
              value={fA}
              onChange={(e) => setFA(e.target.value)}
              required
            />
            <Button type="submit" variant="outline" size="sm" className="w-full">
              <Plus className="h-3.5 w-3.5" />
              {isEn ? 'Add FAQ' : 'إضافة سؤال وإجابة'}
            </Button>
          </form>
          <div className="space-y-2 text-xs max-h-56 overflow-y-auto">
            {collections.faqs.map((f) => {
              const displayQ = isEn ? pick(f, 'question').text || f.questionAr : f.questionAr;
              const displayA = isEn ? pick(f, 'answer').text || f.answerAr : f.answerAr;
              return (
                <div
                  key={f.id}
                  className="rounded-lg border border-[#22307A] bg-[#0B1440] p-2.5 flex items-start justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-[#EEF0FF]">{displayQ}</p>
                    <p className="text-[#A9B1E0] line-clamp-2">{displayA}</p>
                  </div>
                  <button
                    type="button"
                    aria-label={isEn ? `Delete question ${displayQ}` : `حذف سؤال ${f.questionAr}`}
                    onClick={() =>
                      void apiFetch(`/admin/cms/faqs/${f.id}`, { method: 'DELETE' }).then(loadData)
                    }
                    className="text-[#FF9CAA] p-1 hover:bg-[#18266E] rounded cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </Card>
      </div>
    </div>
  );
}
