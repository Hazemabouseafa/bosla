'use client';

import React from 'react';
import { MessageSquareQuote, Star } from 'lucide-react';
import { useI18n } from '@/i18n/I18nProvider';
import { useBoslaLiveTheme } from '@/components/layout/BoslaLiveThemeProvider';

export interface PublicTestimonialItem {
  id: string;
  studentNameAr?: string | null;
  studentNameEn?: string | null;
  authorName?: string | null;
  roleTitleAr?: string | null;
  roleTitleEn?: string | null;
  authorRoleAr?: string | null;
  companyAr?: string | null;
  companyEn?: string | null;
  quoteAr: string;
  quoteEn?: string | null;
  rating: number;
  avatarUrl?: string | null;
}

export function BoslaTestimonialsSection({
  testimonials,
  badgeAr,
  titleAr,
  subtitleAr,
  editorActive = false,
  onSelectSectionInEditor,
}: {
  testimonials: PublicTestimonialItem[];
  badgeAr?: string;
  titleAr?: string;
  subtitleAr?: string;
  editorActive?: boolean;
  onSelectSectionInEditor?: () => void;
}) {
  const { locale: uiLocale, formatNumber, t } = useI18n();
  const { editorContentLocale } = useBoslaLiveTheme();
  const isEn = (editorContentLocale ?? uiLocale) === 'en';
  const resolvedBadge = badgeAr?.trim() || t('testimonials.badge');
  const resolvedTitle = titleAr?.trim() || t('testimonials.title');
  const resolvedSubtitle = subtitleAr?.trim() || t('testimonials.subtitle');

  if (!testimonials || testimonials.length === 0) {
    if (!editorActive) return null;
    return (
      <section
        id="testimonials"
        data-section-state="enabled-empty"
        onClick={() => onSelectSectionInEditor?.()}
        style={{ backgroundColor: 'var(--bosla-color-blue-support)' }}
        className="py-10 text-center text-[var(--bosla-color-ink)] border-y border-dashed border-[var(--bosla-home-border-strong)]"
      >
        <p className="text-xs font-extrabold text-[var(--bosla-color-purple-ink)]">
          {isEn
            ? 'Section Enabled — No Published Testimonials Yet'
            : 'هذا القسم مفعّل للعرض — لا توجد آراء متدربين منشورة في قاعدة البيانات حالياً'}
        </p>
      </section>
    );
  }

  return (
    <section
      id="testimonials"
      onClick={() => onSelectSectionInEditor?.()}
      style={{
        backgroundColor: 'var(--bosla-color-blue-support)',
        backgroundImage: 'var(--bosla-band-testimonials)',
      }}
      className="relative py-16 sm:py-20 text-[var(--bosla-color-ink)]"
      aria-labelledby="testimonials-heading"
    >
      <div className="mx-auto max-w-[1320px] px-4 sm:px-8 space-y-10">
        <div className="max-w-[58ch] space-y-2">
          <div className="inline-flex items-center gap-2 text-xs font-extrabold text-[var(--bosla-color-purple-ink)]">
            <MessageSquareQuote className="h-4 w-4 text-[var(--bosla-color-purple-ink)]" aria-hidden="true" />
            <span data-bosla-live-field="testimonials.badge">{resolvedBadge}</span>
          </div>
          <h2
            id="testimonials-heading"
            data-bosla-live-field="testimonials.title"
            className="text-[clamp(1.8rem,3.1vw,2.6rem)] font-black leading-[1.28] text-[var(--bosla-color-ink)] bosla-display-font"
          >
            {resolvedTitle}
          </h2>
          <p
            data-bosla-live-field="testimonials.subtitle"
            className="text-sm sm:text-base leading-[1.75] font-medium text-[var(--bosla-color-ink-muted)]"
          >
            {resolvedSubtitle}
          </p>
        </div>

        <div
          className={`grid gap-6 ${
            testimonials.length === 1
              ? 'max-w-2xl'
              : testimonials.length === 2
                ? 'md:grid-cols-2'
                : 'md:grid-cols-2 lg:grid-cols-3'
          }`}
        >
          {testimonials.map((item, idx) => {
            const name = isEn
              ? item.studentNameEn || item.studentNameAr || item.authorName || 'BOSLA Trainee'
              : item.studentNameAr || item.authorName || 'متدرب بالأكاديمية';
            const roleLine = isEn
              ? [item.roleTitleEn || item.roleTitleAr || item.authorRoleAr, item.companyEn || item.companyAr]
                  .filter(Boolean)
                  .join(' — ')
              : [item.roleTitleAr || item.authorRoleAr, item.companyAr]
                  .filter(Boolean)
                  .join(' — ');
            const quoteText = isEn ? item.quoteEn || item.quoteAr : item.quoteAr;
            const rating = Math.max(1, Math.min(5, Number(item.rating || 5)));
            const isPurpleHighlight = idx === 0;

            return (
              <article
                key={item.id}
                className={`flex flex-col justify-between gap-5 rounded-3xl border p-6 shadow-[0_18px_36px_-22px_rgba(4,8,28,0.65)] ${
                  isPurpleHighlight
                    ? 'bosla-preserve-dark border-[var(--bosla-home-border-strong)] bg-[image:var(--bosla-gradient-purple)] text-[var(--bosla-color-white)]'
                    : 'border-[var(--bosla-home-border)] bg-[var(--bosla-color-surface)] text-[var(--bosla-color-ink)]'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div
                      className={`flex items-center gap-1 ${
                        isPurpleHighlight ? 'text-[#FDE68A]' : 'text-[rgb(var(--bosla-rgb-warning))]'
                      }`}
                      aria-label={
                        isEn
                          ? `Rating ${formatNumber(rating)} out of 5`
                          : `التقييم ${formatNumber(rating)} من 5`
                      }
                    >
                      {Array.from({ length: rating }).map((_, i) => (
                        <Star key={i} className="h-4 w-4 fill-current" aria-hidden="true" />
                      ))}
                    </div>
                    <span
                      className={`text-xs font-extrabold ${
                        isPurpleHighlight ? 'text-[#EDE9FE]' : 'text-[var(--bosla-color-purple-ink)]'
                      }`}
                      aria-hidden="true"
                    >
                      «»
                    </span>
                  </div>
                  <blockquote
                    className={`text-sm sm:text-base leading-[1.82] font-medium ${
                      isPurpleHighlight ? 'text-[var(--bosla-color-white)]' : 'text-[var(--bosla-color-ink)]'
                    }`}
                  >
                    “{quoteText}”
                  </blockquote>
                </div>

                <div
                  className={`flex items-center gap-3 border-t pt-4 ${
                    isPurpleHighlight ? 'border-white/20' : 'border-[var(--bosla-home-divider)]'
                  }`}
                >
                  {item.avatarUrl && (
                    <img
                      src={item.avatarUrl}
                      alt={name}
                      className={`h-10 w-10 rounded-full object-cover border shrink-0 ${
                        isPurpleHighlight ? 'border-white/35' : 'border-[var(--bosla-home-border)]'
                      }`}
                    />
                  )}
                  <div className="min-w-0">
                    <p
                      className={`text-sm font-extrabold truncate ${
                        isPurpleHighlight ? 'text-[var(--bosla-color-white)]' : 'text-[var(--bosla-color-ink)]'
                      }`}
                    >
                      {name}
                    </p>
                    {roleLine && (
                      <p
                        className={`text-xs font-bold truncate ${
                          isPurpleHighlight ? 'text-[#EDE9FE]' : 'text-[var(--bosla-color-purple-ink)]'
                        }`}
                      >
                        {roleLine}
                      </p>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
