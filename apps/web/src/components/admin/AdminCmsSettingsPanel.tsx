'use client';

import { TextInput } from '@/components/ui/FormControls';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bell,
  Building2,
  Eye,
  EyeOff,
  HelpCircle,
  Loader2,
  MessageSquareQuote,
  PencilLine,
  Plus,
  Save,
  Send,
  Settings,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { apiFetch, uploadCourseImage } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useI18n } from '@/i18n/I18nProvider';
import { Badge, Button, Card, Field, inputClassName } from '@/components/ui/primitives';
import { ImageUploadField } from '@/components/media/ImageUploadField';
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
  const [whatsappNumber, setWhatsappNumber] = useState('');
  const [supportEmail, setSupportEmail] = useState('');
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

  const [editingPartnerId, setEditingPartnerId] = useState<string | null>(null);
  const [pName, setPName] = useState('');
  const [pNameEn, setPNameEn] = useState('');
  const [pLogoUrl, setPLogoUrl] = useState('');
  const [pWebsiteUrl, setPWebsiteUrl] = useState('');
  const [pDesc, setPDesc] = useState('');
  const [pDescEn, setPDescEn] = useState('');
  const [pSortOrder, setPSortOrder] = useState(0);
  const [pIsPublished, setPIsPublished] = useState(true);
  const [savingPartner, setSavingPartner] = useState(false);
  const [uploadingPartnerLogoId, setUploadingPartnerLogoId] = useState<string | null>(null);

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

  const resetPartnerForm = () => {
    setEditingPartnerId(null);
    setPName('');
    setPNameEn('');
    setPLogoUrl('');
    setPWebsiteUrl('');
    setPDesc('');
    setPDescEn('');
    setPSortOrder(0);
    setPIsPublished(true);
  };

  const startEditPartner = (partner: any) => {
    setEditingPartnerId(partner.id);
    setPName(partner.nameAr || '');
    setPNameEn(partner.nameEn || '');
    setPLogoUrl(partner.logoUrl || '');
    setPWebsiteUrl(partner.websiteUrl || '');
    setPDesc(partner.descriptionAr || '');
    setPDescEn(partner.descriptionEn || '');
    setPSortOrder(Number(partner.sortOrder ?? 0));
    setPIsPublished(partner.isPublished !== false);
  };

  const handleSavePartner = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPartner(true);
    try {
      await apiFetch('/admin/cms/partners', {
        method: 'POST',
        body: JSON.stringify({
          ...(editingPartnerId ? { id: editingPartnerId } : {}),
          nameAr: pName.trim(),
          nameEn: pNameEn.trim() || null,
          logoUrl: pLogoUrl.trim() || null,
          websiteUrl: pWebsiteUrl.trim() || null,
          descriptionAr: pDesc.trim() || null,
          descriptionEn: pDescEn.trim() || null,
          sortOrder: Number.isFinite(Number(pSortOrder)) ? Math.max(0, Number(pSortOrder)) : 0,
          isPublished: pIsPublished,
        }),
      });
      const wasEdit = Boolean(editingPartnerId);
      resetPartnerForm();
      pushToast(
        wasEdit
          ? isEn
            ? 'Partner & logo updated successfully'
            : 'تم تحديث بيانات الشريك وشعاره بنجاح'
          : isEn
            ? 'Partner added successfully'
            : 'تمت إضافة الشريك بنجاح',
        'success',
      );
      await loadData();
    } catch (err: any) {
      pushToast(
        err?.message || (isEn ? 'Unable to save partner' : 'تعذر حفظ بيانات الشريك'),
        'error',
      );
    } finally {
      setSavingPartner(false);
    }
  };

  const handleQuickPartnerLogoUpload = async (partner: any, file: File | undefined | null) => {
    if (!file) return;
    setUploadingPartnerLogoId(partner.id);
    try {
      const uploaded = await uploadCourseImage(file);
      await apiFetch('/admin/cms/partners', {
        method: 'POST',
        body: JSON.stringify({
          id: partner.id,
          logoUrl: uploaded.url,
        }),
      });
      if (editingPartnerId === partner.id) {
        setPLogoUrl(uploaded.url);
      }
      pushToast(
        isEn ? 'Partner logo uploaded and saved' : 'تم رفع وحفظ شعار الشريك بنجاح',
        'success',
      );
      await loadData();
    } catch (err: any) {
      pushToast(
        err?.message || (isEn ? 'Unable to upload logo' : 'تعذر رفع شعار الشريك'),
        'error',
      );
    } finally {
      setUploadingPartnerLogoId(null);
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
                <TextInput
                  id="set-name"
                  value={siteNameAr}
                  onChange={(e) => setSiteNameAr(e.target.value)}
                />
              </Field>
              <Field id="set-slogan" label={isEn ? 'Tagline / Slogan' : 'الشعار التعريفي'}>
                <TextInput
                  id="set-slogan"
                  value={sloganAr}
                  onChange={(e) => setSloganAr(e.target.value)}
                />
              </Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field id="set-wa" label={isEn ? 'Official WhatsApp Number' : 'رقم واتساب الرسمي'}>
                <TextInput
                  id="set-wa"
                  dir="ltr"
                  value={whatsappNumber}
                  onChange={(e) => setWhatsappNumber(e.target.value)}
                />
              </Field>
              <Field id="set-email" label={isEn ? 'Support Email' : 'بريد الدعم الفني'}>
                <TextInput
                  id="set-email"
                  dir="ltr"
                  value={supportEmail}
                  onChange={(e) => setSupportEmail(e.target.value)}
                />
              </Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field id="set-fb" label={isEn ? 'Facebook URL' : 'رابط فيسبوك'}>
                <TextInput
                  id="set-fb"
                  dir="ltr"
                  value={facebookUrl}
                  onChange={(e) => setFacebookUrl(e.target.value)}
                />
              </Field>
              <Field id="set-ig" label={isEn ? 'Instagram URL' : 'رابط إنستغرام'}>
                <TextInput
                  id="set-ig"
                  dir="ltr"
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
                  <TextInput
                    id="wm-opacity"
                    type="number"
                    step="0.02"
                    min={0.08}
                    max={0.55}
                    dir="ltr"
                    value={wmOpacity}
                    onChange={(e) => setWmOpacity(Number(e.target.value))}
                  />
                </Field>
                <Field
                  id="wm-interval"
                  label={isEn ? 'Reposition Interval (seconds)' : 'فترة تغيير الموضع (بالثواني)'}
                >
                  <TextInput
                    id="wm-interval"
                    type="number"
                    min={4}
                    max={60}
                    dir="ltr"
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
                <TextInput
                  id="bc-url"
                  dir="ltr"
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
              <TextInput
                id="bc-title"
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

      {/* Dedicated Success Partners & Logos Management */}
      <Card className="p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-bosla-line pb-3">
          <div>
            <h3 className="text-base font-extrabold text-bosla-ink flex items-center gap-2">
              <Building2 className="h-4 w-4 text-bosla-tealText" />
              {isEn
                ? `Success Partners & Logos (${formatNumber(collections.partners.length)})`
                : `شركاء النجاح وشعاراتهم (${collections.partners.length})`}
            </h3>
            <p className="text-xs text-bosla-muted mt-1">
              {isEn
                ? 'Upload partner logo images from your device to display them in the homepage partners showcase.'
                : 'ارفع شعارات الشركاء من جهازك (PNG / WebP / JPG / GIF) لتظهر تلقائيًا في قسم شركاء النجاح على الصفحة الرئيسية.'}
            </p>
          </div>
          {editingPartnerId && (
            <Button type="button" variant="outline" size="sm" onClick={resetPartnerForm}>
              <X className="h-3.5 w-3.5" />
              {isEn ? 'Cancel Edit' : 'إلغاء التعديل'}
            </Button>
          )}
        </div>

        <form onSubmit={handleSavePartner} className="space-y-4 text-xs">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label={isEn ? 'Partner Name (Arabic)' : 'اسم الشريك (بالعربية)'} required>
              <TextInput
                aria-label={isEn ? 'Partner name' : 'اسم الشريك'}
                placeholder={isEn ? 'Company or organization name' : 'اسم الشركة أو المؤسسة'}
                value={pName}
                onChange={(e) => setPName(e.target.value)}
                required
              />
            </Field>
            <Field label={isEn ? 'Partner Name (English)' : 'اسم الشريك (بالإنجليزية — اختياري)'}>
              <TextInput
                dir="ltr"
                aria-label={isEn ? 'Partner English name' : 'اسم الشريك بالإنجليزية'}
                placeholder="Partner Name (EN)"
                value={pNameEn}
                onChange={(e) => setPNameEn(e.target.value)}
              />
            </Field>
            <Field label={isEn ? 'Partner Website (optional)' : 'رابط موقع الشريك (اختياري)'}>
              <TextInput
                dir="ltr"
                aria-label={isEn ? 'Partner website' : 'رابط موقع الشريك'}
                placeholder="https://partner-site.com"
                value={pWebsiteUrl}
                onChange={(e) => setPWebsiteUrl(e.target.value)}
              />
            </Field>
            <Field label={isEn ? 'Display Order' : 'ترتيب الظهور'}>
              <TextInput
                type="number"
                dir="ltr"
                min={0}
                max={9999}
                value={pSortOrder}
                onChange={(e) => setPSortOrder(Number(e.target.value) || 0)}
              />
            </Field>
          </div>

          <ImageUploadField
            inputId="partner-logo-file"
            urlInputId="partner-logo-url"
            label={
              isEn
                ? 'Partner Logo Image (direct upload from device)'
                : 'صورة شعار الشريك (رفع مباشر من جهازك)'
            }
            value={pLogoUrl}
            onChange={setPLogoUrl}
            isEn={isEn}
            imageFit="contain"
            allowClear
            urlPlaceholder="/api/v1/media/images/cover-...webp"
            emptyText={isEn ? 'No partner logo uploaded yet' : 'لم يتم رفع شعار لهذا الشريك بعد'}
            successToastText={
              isEn ? 'Partner logo uploaded cleanly' : 'تم رفع شعار الشريك من جهازك بنجاح'
            }
          />

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={isEn ? 'Short Description (Arabic)' : 'وصف الشراكة (عربي — اختياري)'}>
              <TextInput
                aria-label={isEn ? 'Partnership description' : 'وصف الشراكة'}
                placeholder={isEn ? 'Short description (optional)' : 'وصف مختصر (اختياري)'}
                value={pDesc}
                onChange={(e) => setPDesc(e.target.value)}
              />
            </Field>
            <Field label={isEn ? 'Short Description (English)' : 'وصف الشراكة (إنجليزي — اختياري)'}>
              <TextInput
                dir="ltr"
                aria-label={isEn ? 'Partnership English description' : 'وصف الشراكة بالإنجليزية'}
                placeholder="Short description (EN — optional)"
                value={pDescEn}
                onChange={(e) => setPDescEn(e.target.value)}
              />
            </Field>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-bosla-ink cursor-pointer">
              <input
                type="checkbox"
                checked={pIsPublished}
                onChange={(e) => setPIsPublished(e.target.checked)}
                className="h-4 w-4 rounded border-bosla-line"
              />
              <span>{isEn ? 'Published on website' : 'منشور وظاهر على الموقع'}</span>
            </label>

            <Button type="submit" variant="primary" size="sm" disabled={savingPartner}>
              {savingPartner ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : editingPartnerId ? (
                <Save className="h-3.5 w-3.5" />
              ) : (
                <Plus className="h-3.5 w-3.5" />
              )}
              <span>
                {editingPartnerId
                  ? isEn
                    ? 'Save Partner Changes'
                    : 'حفظ تعديلات الشريك والشعار'
                  : isEn
                    ? 'Add Partner'
                    : 'إضافة الشريك وحفظ الشعار'}
              </span>
            </Button>
          </div>
        </form>

        <div className="grid gap-3 md:grid-cols-2 text-xs max-h-[28rem] overflow-y-auto pt-2 border-t border-bosla-line/70">
          {collections.partners.map((p) => {
            const displayName = isEn ? pick(p, 'name').text || p.nameAr : p.nameAr;
            const displayDesc = isEn
              ? pick(p, 'description').text || p.descriptionAr
              : p.descriptionAr;
            const isUploadingThis = uploadingPartnerLogoId === p.id;
            return (
              <div
                key={p.id}
                className="rounded-xl border border-bosla-line bg-bosla-abyss/45 p-3 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="h-14 w-20 shrink-0 rounded-lg border border-bosla-line bg-white p-1.5 flex items-center justify-center overflow-hidden">
                    {p.logoUrl ? (
                      <img
                        src={p.logoUrl}
                        alt={displayName}
                        className="max-h-full max-w-full object-contain"
                      />
                    ) : (
                      <span className="text-[10px] font-bold text-slate-500 text-center leading-tight">
                        {isEn ? 'No logo' : 'بلا شعار'}
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="font-bold text-bosla-ink truncate">{displayName}</p>
                      <Badge tone={p.isPublished !== false ? 'success' : 'neutral'}>
                        {p.isPublished !== false
                          ? isEn
                            ? 'Published'
                            : 'منشور'
                          : isEn
                            ? 'Hidden'
                            : 'مخفي'}
                      </Badge>
                      {!p.logoUrl && (
                        <Badge tone="warning">{isEn ? 'Needs logo' : 'ينتظر شعاراً'}</Badge>
                      )}
                    </div>
                    {displayDesc && <p className="text-bosla-muted truncate">{displayDesc}</p>}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <label
                    className="inline-flex items-center gap-1 rounded-lg border border-bosla-line bg-bosla-surface px-2.5 py-1.5 text-[11px] font-bold text-bosla-ink hover:bg-bosla-surfaceHover cursor-pointer"
                    title={isEn ? 'Upload partner logo' : 'رفع شعار للشريك'}
                  >
                    {isUploadingThis ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Upload className="h-3.5 w-3.5" />
                    )}
                    <span>{p.logoUrl ? (isEn ? 'Change' : 'تغيير الشعار') : isEn ? 'Upload' : 'رفع شعار'}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      className="sr-only"
                      disabled={isUploadingThis}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        void handleQuickPartnerLogoUpload(p, f);
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    aria-label={isEn ? `Edit partner ${displayName}` : `تعديل شريك ${p.nameAr}`}
                    onClick={() => startEditPartner(p)}
                    className="text-bosla-tealText p-1.5 hover:bg-bosla-surfaceHover rounded-lg cursor-pointer"
                    title={isEn ? 'Edit' : 'تعديل'}
                  >
                    <PencilLine className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={isEn ? `Delete partner ${displayName}` : `حذف شريك ${p.nameAr}`}
                    onClick={() => {
                      void apiFetch(`/admin/cms/partners/${p.id}`, { method: 'DELETE' }).then(() => {
                        if (editingPartnerId === p.id) resetPartnerForm();
                        return loadData();
                      });
                    }}
                    className="text-bosla-danger p-1.5 hover:bg-bosla-surfaceHover rounded-lg cursor-pointer"
                    title={isEn ? 'Delete' : 'حذف'}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      {/* Testimonials & FAQs CRUD */}
      <div className="grid gap-6 md:grid-cols-2 items-start">
        {/* Testimonials */}
        <Card className="p-5 space-y-4">
          <h3 className="text-base font-extrabold text-[#EEF0FF] flex items-center gap-2">
            <MessageSquareQuote className="h-4 w-4 text-[#8CA2FF]" />
            {isEn
              ? `Student Testimonials (${formatNumber(collections.testimonials.length)})`
              : `آراء وتجارب الطلاب (${collections.testimonials.length})`}
          </h3>
          <form onSubmit={handleAddTestimonial} className="space-y-2.5 text-xs">
            <TextInput
              aria-label={isEn ? 'Student name in testimonial' : 'اسم الطالب في التوصية'}
              placeholder={isEn ? 'Student name' : 'اسم الطالب'}
              value={tName}
              onChange={(e) => setTName(e.target.value)}
              required
            />
            <TextInput
              aria-label={isEn ? 'Role or job title' : 'الصفة أو الوظيفة'}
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



        {/* FAQs */}
        <Card className="p-5 space-y-4">
          <h3 className="text-base font-extrabold text-[#EEF0FF] flex items-center gap-2">
            <HelpCircle className="h-4 w-4 text-[#8CA2FF]" />
            {isEn
              ? `Frequently Asked Questions (${formatNumber(collections.faqs.length)})`
              : `الأسئلة الشائعة (${collections.faqs.length})`}
          </h3>
          <form onSubmit={handleAddFaq} className="space-y-2.5 text-xs">
            <TextInput
              aria-label={isEn ? 'FAQ question' : 'السؤال الشائع'}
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
