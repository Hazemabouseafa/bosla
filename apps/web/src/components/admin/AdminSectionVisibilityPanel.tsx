'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  LayoutGrid,
  Lock,
  RefreshCw,
  RotateCcw,
  Search,
} from 'lucide-react';
import { LIVE_SECTION_TEMPLATE_REGISTRY, type BoslaLocale } from '@bosla/shared';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useI18n } from '@/i18n/I18nProvider';
import {
  resolveSectionVisibility,
  SITE_SECTIONS_CATALOG,
  type SectionVisibilityMap,
  type SiteSectionKey,
} from '@/lib/section-visibility';
import { Badge, Button, Card, inputClassName } from '@/components/ui/primitives';

export function AdminSectionVisibilityPanel() {
  const { pushToast } = useAuth();
  const { isEn, locale: uiLocale } = useI18n();
  const [visLocale, setVisLocale] = useState<BoslaLocale>(() => uiLocale);
  const [visibility, setVisibility] = useState<SectionVisibilityMap>(() =>
    resolveSectionVisibility(null),
  );
  const [draftDiffMap, setDraftDiffMap] = useState<Record<string, boolean>>({});
  const [sectionDataCounts, setSectionDataCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<'ALL' | 'VISIBLE' | 'HIDDEN'>('ALL');

  const settingsKey = visLocale === 'en' ? 'section_visibility_en' : 'section_visibility';

  const loadVisibility = useCallback(async () => {
    setLoading(true);
    try {
      const [col, liveState] = await Promise.all([
        apiFetch<{ settings?: Record<string, any> }>('/admin/cms/collections'),
        apiFetch<any>(`/admin/live-editor/state?pageKey=home&locale=${visLocale}`).catch(
          () => null,
        ),
      ]);
      const raw =
        visLocale === 'en'
          ? col?.settings?.section_visibility_en ?? col?.settings?.section_visibility ?? null
          : col?.settings?.section_visibility ?? col?.settings?.platform?.sectionVisibility ?? null;
      const resolved = resolveSectionVisibility(raw);
      resolved.hero = true;
      setVisibility(resolved);

      if (liveState?.sectionDataCounts && typeof liveState.sectionDataCounts === 'object') {
        setSectionDataCounts(liveState.sectionDataCounts);
      }

      const pubSecs: Array<{ id?: string; visible?: boolean }> = Array.isArray(
        liveState?.publishedConfig?.sections,
      )
        ? liveState.publishedConfig.sections
        : [];
      const draftSecs: Array<{ id?: string; visible?: boolean }> = Array.isArray(
        liveState?.draftConfig?.sections,
      )
        ? liveState.draftConfig.sections
        : [];
      const pubMap = new Map(pubSecs.map((s) => [s.id, s.visible !== false]));
      const diffs: Record<string, boolean> = {};
      for (const s of draftSecs) {
        if (!s.id) continue;
        const pubVal = pubMap.get(s.id);
        const draftVal = s.visible !== false;
        if (pubVal !== undefined && pubVal !== draftVal) {
          diffs[s.id] = draftVal;
        }
      }
      setDraftDiffMap(diffs);
    } catch (err: any) {
      pushToast(
        err?.message || (isEn ? 'Unable to load section visibility' : 'تعذر تحميل إعدادات ظهور الأقسام'),
        'error',
      );
    } finally {
      setLoading(false);
    }
  }, [isEn, pushToast, visLocale]);

  useEffect(() => {
    void loadVisibility();
  }, [loadVisibility]);

  const persistMap = async (
    nextMap: SectionVisibilityMap,
    toastText: string,
    busyKey: string,
  ) => {
    const safeMap: SectionVisibilityMap = { ...nextMap, hero: true };
    setSavingKey(busyKey);
    try {
      await apiFetch(`/admin/settings/${settingsKey}`, {
        method: 'PUT',
        body: JSON.stringify({ value: safeMap }),
      });
      setVisibility(safeMap);
      await loadVisibility();
      pushToast(toastText, 'success');
    } catch (err: any) {
      // Never apply optimistic state when API save fails
      pushToast(err?.message || (isEn ? 'Failed to save section state' : 'تعذر حفظ حالة القسم'), 'error');
    } finally {
      setSavingKey(null);
    }
  };

  const handleToggle = async (key: SiteSectionKey, title: string) => {
    if (key === 'hero') {
      pushToast(
        isEn
          ? LIVE_SECTION_TEMPLATE_REGISTRY.hero.lockedReasonEn || 'Hero cannot be hidden'
          : LIVE_SECTION_TEMPLATE_REGISTRY.hero.lockedReasonAr || 'القسم الرئيسي لا يمكن إخفاؤه',
        'info',
      );
      return;
    }
    const nextVisible = !visibility[key];
    const nextMap: SectionVisibilityMap = {
      ...visibility,
      [key]: nextVisible,
      hero: true,
    };
    await persistMap(
      nextMap,
      isEn
        ? nextVisible
          ? `"${title}" is now visible (${visLocale.toUpperCase()})`
          : `"${title}" is now hidden (${visLocale.toUpperCase()})`
        : nextVisible
          ? `تم إظهار "${title}" للزوار (${visLocale.toUpperCase()}) بنجاح`
          : `تم إخفاء "${title}" عن الزوار (${visLocale.toUpperCase()}) بنجاح`,
      key,
    );
  };

  const handleShowAll = async () => {
    const allVisible = resolveSectionVisibility({});
    allVisible.hero = true;
    await persistMap(
      allVisible,
      isEn
        ? `Enabled all ${SITE_SECTIONS_CATALOG.length} sections (${visLocale.toUpperCase()})`
        : `تم إظهار جميع أقسام المنصة (${visLocale.toUpperCase()}) بنجاح`,
      '__all__',
    );
  };

  const visibleCount = useMemo(
    () => SITE_SECTIONS_CATALOG.filter((s) => visibility[s.key]).length,
    [visibility],
  );
  const hiddenCount = SITE_SECTIONS_CATALOG.length - visibleCount;

  const filteredSections = useMemo(() => {
    const q = search.trim().toLowerCase();
    return SITE_SECTIONS_CATALOG.filter((item) => {
      const isVisible = visibility[item.key];
      if (filterMode === 'VISIBLE' && !isVisible) return false;
      if (filterMode === 'HIDDEN' && isVisible) return false;
      if (!q) return true;
      return (
        item.titleAr.toLowerCase().includes(q) ||
        item.titleEn.toLowerCase().includes(q) ||
        item.descriptionAr.toLowerCase().includes(q) ||
        item.descriptionEn.toLowerCase().includes(q) ||
        item.key.toLowerCase().includes(q)
      );
    });
  }, [search, filterMode, visibility]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-[#EEF0FF] flex items-center gap-2">
            <LayoutGrid className="h-5 w-5 text-[#8CA2FF]" />
            {isEn
              ? 'Site Sections Visibility Control'
              : 'التحكم في إظهار وإخفاء أقسام الموقع (Sections Control)'}
          </h2>
          <p className="text-sm text-[#A9B1E0] mt-0.5">
            {isEn
              ? 'Manage published section visibility per language cleanly; synced atomically with Live Visual Editor.'
              : 'أظهر أو أخفِ أي قسم في الصفحة الرئيسية أو التذييل لكل لغة على حدة مع مزامنة مباشرة مع المحرر البصري.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-[#22307A] bg-[#0F1A4A] p-1">
            <button
              type="button"
              data-testid="admin-vis-locale-ar"
              onClick={() => setVisLocale('ar')}
              className={`rounded-lg px-2.5 py-1 text-xs font-extrabold cursor-pointer ${
                visLocale === 'ar' ? 'bg-[#7C95FF] text-[#070D2B]' : 'text-[#A9B1E0]'
              }`}
            >
              <Globe className="inline h-3.5 w-3.5 me-1" />
              AR
            </button>
            <button
              type="button"
              data-testid="admin-vis-locale-en"
              onClick={() => setVisLocale('en')}
              className={`rounded-lg px-2.5 py-1 text-xs font-extrabold cursor-pointer ${
                visLocale === 'en' ? 'bg-[#7C95FF] text-[#070D2B]' : 'text-[#A9B1E0]'
              }`}
            >
              <Globe className="inline h-3.5 w-3.5 me-1" />
              EN
            </button>
          </div>

          <Link href="/" target="_blank">
            <Button type="button" variant="outline" size="sm">
              <ExternalLink className="h-4 w-4" />
              {isEn ? 'Preview Homepage' : 'معاينة الرئيسية'}
            </Button>
          </Link>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void loadVisibility()}
            disabled={loading || savingKey !== null}
          >
            <RefreshCw className="h-4 w-4" />
            {isEn ? 'Refresh' : 'تحديث الحالة'}
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={() => void handleShowAll()}
            disabled={savingKey !== null || hiddenCount === 0}
          >
            <RotateCcw className="h-4 w-4" />
            {isEn ? 'Show All Sections' : 'إظهار جميع الأقسام'}
          </Button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="p-4 flex items-center gap-3">
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#8CA2FF]/30 bg-[#7C95FF]/15 text-[#8CA2FF]">
            <LayoutGrid className="h-5 w-5" />
          </span>
          <div>
            <p className="text-xs font-bold text-[#A9B1E0]">
              {isEn ? 'Total Sections' : 'إجمالي الأقسام القابلة للتحكم'}
            </p>
            <p className="text-xl font-extrabold text-[#EEF0FF]">{SITE_SECTIONS_CATALOG.length}</p>
          </div>
        </Card>
        <Card className="p-4 flex items-center gap-3">
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#77E2B5]/30 bg-[#77E2B5]/15 text-[#77E2B5]">
            <CheckCircle2 className="h-5 w-5" />
          </span>
          <div>
            <p className="text-xs font-bold text-[#A9B1E0]">
              {isEn ? `Visible (${visLocale.toUpperCase()})` : `الأقسام الظاهرة (${visLocale.toUpperCase()})`}
            </p>
            <p className="text-xl font-extrabold text-[#77E2B5]">{visibleCount}</p>
          </div>
        </Card>
        <Card className="p-4 flex items-center gap-3">
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#FF9CAA]/30 bg-[#FF9CAA]/15 text-[#FF9CAA]">
            <EyeOff className="h-5 w-5" />
          </span>
          <div>
            <p className="text-xs font-bold text-[#A9B1E0]">
              {isEn ? `Hidden (${visLocale.toUpperCase()})` : `الأقسام المخفية (${visLocale.toUpperCase()})`}
            </p>
            <p className="text-xl font-extrabold text-[#FF9CAA]">{hiddenCount}</p>
          </div>
        </Card>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[240px] max-w-md">
          <label htmlFor="sec-search" className="visually-hidden">
            {isEn ? 'Search site sections' : 'ابحث في أقسام الموقع'}
          </label>
          <input
            id="sec-search"
            type="search"
            className={`${inputClassName} ps-9`}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              isEn
                ? 'Search by section name or key (e.g. hero, courses...)'
                : 'ابحث باسم القسم أو المعرف (مثل: الدبلومات، hero...)'
            }
          />
          <Search className="pointer-events-none absolute start-3 top-3 h-4 w-4 text-[#A9B1E0]" />
        </div>

        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: 'ALL', label: `${isEn ? 'All' : 'الكل'} (${SITE_SECTIONS_CATALOG.length})` },
              { id: 'VISIBLE', label: `${isEn ? 'Visible' : 'الظاهرة'} (${visibleCount})` },
              { id: 'HIDDEN', label: `${isEn ? 'Hidden' : 'المخفية'} (${hiddenCount})` },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilterMode(f.id)}
              className={`min-h-[40px] rounded-xl border px-3.5 text-xs font-extrabold transition-colors cursor-pointer ${
                filterMode === f.id
                  ? 'border-[#8CA2FF] bg-[#7C95FF] text-[#070D2B]'
                  : 'border-[#22307A] bg-[#0F1A4A] text-[#A9B1E0] hover:border-[#8CA2FF] hover:text-[#EEF0FF]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Sections Grid */}
      {loading ? (
        <Card className="p-8 text-center text-sm text-[#A9B1E0]">
          {isEn ? 'Loading sections visibility state...' : 'جاري تحميل خريطة الأقسام وحالتها...'}
        </Card>
      ) : filteredSections.length === 0 ? (
        <Card className="p-8 text-center text-sm text-[#A9B1E0]">
          {isEn ? 'No sections match your current filter.' : 'لا توجد أقسام مطابقة لمعايير التصفية الحالية.'}
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filteredSections.map((item) => {
            const isHeroLocked = item.key === 'hero';
            const isVisible = isHeroLocked ? true : visibility[item.key];
            const isBusy = savingKey === item.key || savingKey === '__all__';
            const layoutSecId =
              item.key === 'memberships'
                ? 'pricing'
                : item.key === 'instructors'
                  ? 'trainers'
                  : item.key === 'faqs'
                    ? 'faq'
                    : item.key === 'footerCta'
                      ? 'contact'
                      : item.key;
            const draftHasDiff = layoutSecId in draftDiffMap;
            const dbCount =
              typeof sectionDataCounts[item.key] === 'number'
                ? sectionDataCounts[item.key]
                : typeof sectionDataCounts[layoutSecId] === 'number'
                  ? sectionDataCounts[layoutSecId]
                  : null;
            const isEnabledEmpty = isVisible && dbCount === 0;

            return (
              <Card
                key={item.key}
                data-testid={`admin-vis-card-${item.key}`}
                className={`p-5 flex flex-col justify-between gap-4 border transition-colors ${
                  isVisible
                    ? 'border-[#22307A] bg-[#0B1440]'
                    : 'border-[#FF9CAA]/35 bg-[#0B1440]/90'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={isVisible ? 'success' : 'danger'} className="bosla-admin-pill-nowrap">
                        {isVisible
                          ? isEn
                            ? '● Visible to Visitors'
                            : '● ظاهر للزوار'
                          : isEn
                            ? '○ Hidden from Visitors'
                            : '○ مخفي عن الزوار'}
                      </Badge>
                      <Badge tone="info" className="bosla-admin-pill-nowrap">
                        {isEn ? item.areaEn : item.areaAr}
                      </Badge>
                      {isHeroLocked && (
                        <Badge tone="warning" className="bosla-admin-pill-nowrap">
                          <Lock className="inline h-3 w-3 me-1" />
                          {isEn ? 'Locked Visible' : 'إلزامي'}
                        </Badge>
                      )}
                      {isEnabledEmpty && (
                        <Badge tone="warning" className="bosla-admin-pill-nowrap">
                          <Database className="inline h-3 w-3 me-1" />
                          {isEn ? 'Enabled — no DB items' : 'مفعّل — لا توجد بيانات بقاعدة البيانات'}
                        </Badge>
                      )}
                      {draftHasDiff && (
                        <Badge tone="warning" className="bosla-admin-pill-nowrap">
                          <AlertTriangle className="inline h-3 w-3 me-1" />
                          {isEn
                            ? `Unpublished draft: ${draftDiffMap[layoutSecId] ? 'Show' : 'Hide'}`
                            : `مسودة غير منشورة: ${draftDiffMap[layoutSecId] ? 'سيظهر' : 'سيُخفى'}`}
                        </Badge>
                      )}
                    </div>
                    <code
                      dir="ltr"
                      className="rounded-md border border-[#8CA2FF]/20 bg-[#080F33] px-2 py-0.5 text-[11px] font-bold text-[#A9B1E0]"
                    >
                      {item.key}
                    </code>
                  </div>

                  <h3 className="text-base font-extrabold text-[#EEF0FF]">
                    {isEn ? item.titleEn : item.titleAr}
                  </h3>
                  <p className="text-xs sm:text-sm leading-relaxed text-[#A9B1E0]">
                    {isEn ? item.descriptionEn : item.descriptionAr}
                  </p>
                  {isHeroLocked && (
                    <p className="text-[11px] font-semibold text-[#F5B94A]">
                      {isEn
                        ? LIVE_SECTION_TEMPLATE_REGISTRY.hero.lockedReasonEn
                        : LIVE_SECTION_TEMPLATE_REGISTRY.hero.lockedReasonAr}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between gap-3 border-t border-[#1E2B6F] pt-3">
                  <span className="text-xs font-semibold text-[#A9B1E0]">
                    {isEn ? 'Status:' : 'الحالة:'}{' '}
                    <strong className={isVisible ? 'text-[#77E2B5]' : 'text-[#FF9CAA]'}>
                      {isEnabledEmpty
                        ? isEn
                          ? 'Enabled — empty DB'
                          : 'مفعّل على الموقع (بدون بيانات بعد)'
                        : isVisible
                          ? isEn
                            ? 'Enabled on Site'
                            : 'مفعّل على الموقع'
                          : isEn
                            ? 'Disabled & Hidden'
                            : 'معطّل ومخفي'}
                    </strong>
                  </span>
                  {isHeroLocked ? (
                    <Button
                      id={`toggle-section-${item.key}`}
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled
                      title={
                        isEn
                          ? LIVE_SECTION_TEMPLATE_REGISTRY.hero.lockedReasonEn
                          : LIVE_SECTION_TEMPLATE_REGISTRY.hero.lockedReasonAr
                      }
                    >
                      <Lock className="h-4 w-4" />
                      {isEn ? 'Locked' : 'مقفل'}
                    </Button>
                  ) : (
                    <Button
                      id={`toggle-section-${item.key}`}
                      type="button"
                      variant={isVisible ? 'outline' : 'primary'}
                      size="sm"
                      aria-pressed={isVisible}
                      disabled={isBusy}
                      onClick={() => void handleToggle(item.key, isEn ? item.titleEn : item.titleAr)}
                    >
                      {isVisible ? (
                        <>
                          <EyeOff className="h-4 w-4" />
                          {isEn ? 'Hide Section' : 'إخفاء القسم'}
                        </>
                      ) : (
                        <>
                          <Eye className="h-4 w-4" />
                          {isEn ? 'Show Section' : 'إظهار القسم'}
                        </>
                      )}
                    </Button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
