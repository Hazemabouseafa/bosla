import { describe, expect, it } from 'vitest';
import {
  applyEditorialLinkDestination,
  getChangedSharedLinksReport,
  restoreEditorialLinkDefault,
  resolveEditorialLinkState,
  seedCustomSectionLinkOrigins,
  validateEditorialLinkDestination,
  validateLayoutEditorialLinks,
} from './index';

describe('Editorial Link Validation, Canonical Origins & Per-Link Restoration', () => {
  it('validates allowed protocols strictly by field type and rejects dangerous URLs', () => {
    // General editorial links allow internal routes, section anchors, https, mailto, tel
    expect(validateEditorialLinkDestination('/partner-apply', 'editorial_any').valid).toBe(true);
    expect(validateEditorialLinkDestination('#courses-showcase', 'editorial_any').valid).toBe(true);
    expect(validateEditorialLinkDestination('https://bosla.edu.eg/apply?ref=1', 'editorial_any').valid).toBe(true);
    expect(validateEditorialLinkDestination('mailto:team@bosla.edu.eg', 'editorial_any').valid).toBe(true);
    expect(validateEditorialLinkDestination('tel:+201001226683', 'editorial_any').valid).toBe(true);

    // Reject dangerous & malformed inputs
    expect(validateEditorialLinkDestination('javascript:alert(1)', 'editorial_any').valid).toBe(false);
    expect(validateEditorialLinkDestination('data:text/html,<script>', 'editorial_any').valid).toBe(false);
    expect(validateEditorialLinkDestination('//evil.example.com', 'editorial_any').valid).toBe(false);
    expect(validateEditorialLinkDestination('http://insecure.example.com', 'editorial_any').valid).toBe(false);
    expect(validateEditorialLinkDestination('not a valid link', 'editorial_any').valid).toBe(false);

    // Field-type enforcement
    expect(validateEditorialLinkDestination('https://www.facebook.com/BoslaAgri', 'external_https').valid).toBe(true);
    expect(validateEditorialLinkDestination('/courses', 'external_https').valid).toBe(false);
    expect(validateEditorialLinkDestination('mailto:a@b.com', 'email_mailto').valid).toBe(true);
    expect(validateEditorialLinkDestination('https://evil.com', 'email_mailto').valid).toBe(false);
    expect(validateEditorialLinkDestination('https://wa.me/201001226683', 'whatsapp_tel').valid).toBe(true);
    expect(validateEditorialLinkDestination('https://facebook.com/x', 'whatsapp_tel').valid).toBe(false);
  });

  it('tracks immutable built-in origins across multiple edits and restores only targeted link without touching visible label', () => {
    const baseLayout: any = {
      header: { primaryCtaHref: '/register' },
      hero: { primaryCtaHref: '#courses-showcase', secondaryCtaHref: '/register' },
      partners: { ctaLabelAr: 'انضم كشريك نجاح', ctaHref: '/partner-apply' },
      links: {},
      linkOrigins: {},
    };

    // Edit 1
    let edited = applyEditorialLinkDestination(
      baseLayout,
      'partners.cta',
      'https://partners.bosla-external.com/step1',
      'ar',
    );
    // Edit 2
    edited = applyEditorialLinkDestination(edited, 'partners.cta', '/pricing', 'ar');

    expect(edited.partners.ctaHref).toBe('/pricing');
    expect(edited.partners.ctaLabelAr).toBe('انضم كشريك نجاح');

    const st = resolveEditorialLinkState(edited, 'partners.cta', 'ar');
    expect(st.originStatus).toBe('system');
    expect(st.defaultHref).toBe('/partner-apply');
    expect(st.currentHref).toBe('/pricing');
    expect(st.canRestoreDefault).toBe(true);

    // Modify another link to prove restoration targets ONLY partners.cta
    edited = applyEditorialLinkDestination(edited, 'hero.primaryCta', '/events', 'ar');

    const restored = restoreEditorialLinkDefault(edited, 'partners.cta', 'ar');
    expect(restored.ok).toBe(true);
    expect(restored.restoredHref).toBe('/partner-apply');
    expect(restored.layout.partners.ctaHref).toBe('/partner-apply');
    expect(restored.layout.partners.ctaLabelAr).toBe('انضم كشريك نجاح');
    expect(restored.layout.hero.primaryCtaHref).toBe('/events');
    expect(restored.layout.links?.['partners.cta']).toBeUndefined();
  });

  it('records first saved destination for Admin-created custom sections and marks pre-existing undocumented custom links safely', () => {
    const emptyExisting = new Set<string>(['hero']);
    let layout: any = {
      sections: [
        {
          id: 'cta_new_1',
          type: 'cta',
          visible: true,
          singleton: false,
          data: {
            primaryLabelAr: 'سجّل في الملتقى',
            primaryHref: '/events',
          },
        },
        {
          id: 'cta_legacy_old',
          type: 'cta',
          visible: true,
          singleton: false,
          data: {
            primaryLabelAr: 'زر قديم',
            primaryHref: '/legacy-custom-route',
          },
        },
      ],
      links: {},
      linkOrigins: {},
    };

    // Simulate existing 'cta_legacy_old' already existing before seed, while 'cta_new_1' is newly created
    layout = seedCustomSectionLinkOrigins(layout, new Set(['hero', 'cta_legacy_old']));
    expect(layout.linkOrigins['sections.cta_new_1.primaryCta']).toBe('/events');
    expect(layout.linkOrigins['sections.cta_legacy_old.primaryCta']).toBeUndefined();

    // Edit newly created section multiple times -> origin remains '/events'
    layout = applyEditorialLinkDestination(
      layout,
      'sections.cta_new_1.primaryCta',
      '/courses',
      'ar',
    );
    layout = applyEditorialLinkDestination(
      layout,
      'sections.cta_new_1.primaryCta',
      'https://example.com/final',
      'ar',
    );
    const createdState = resolveEditorialLinkState(layout, 'sections.cta_new_1.primaryCta', 'ar');
    expect(createdState.originStatus).toBe('admin_created');
    expect(createdState.defaultHref).toBe('/events');
    const restoredCreated = restoreEditorialLinkDefault(
      layout,
      'sections.cta_new_1.primaryCta',
      'ar',
    );
    expect(restoredCreated.ok).toBe(true);
    expect(restoredCreated.layout.sections[0].data.primaryHref).toBe('/events');

    // Legacy custom section without origin MUST report undocumented & refuse guessing
    const legacyState = resolveEditorialLinkState(
      layout,
      'sections.cta_legacy_old.primaryCta',
      'ar',
    );
    expect(legacyState.originStatus).toBe('undocumented');
    expect(legacyState.defaultHref).toBeNull();
    expect(legacyState.canRestoreDefault).toBe(false);
    const legacyRestoreAttempt = restoreEditorialLinkDefault(
      layout,
      'sections.cta_legacy_old.primaryCta',
      'ar',
    );
    expect(legacyRestoreAttempt.ok).toBe(false);
    expect(legacyRestoreAttempt.reason).toBe('undocumented');
  });

  it('produces pre-publish multi-page notices for shared Footer and Header links', () => {
    const published: any = {
      social: { facebookUrl: 'https://www.facebook.com/BoslaAgri' },
      partners: { ctaHref: '/partner-apply' },
      links: {},
      linkOrigins: { 'social.facebook': 'https://www.facebook.com/BoslaAgri' },
    };
    let draft = applyEditorialLinkDestination(
      published,
      'social.facebook',
      'https://www.facebook.com/BoslaOfficialAR',
      'ar',
    );
    // Changing page-local partners.cta should NOT show up as a shared multi-page warning
    draft = applyEditorialLinkDestination(draft, 'partners.cta', '/pricing', 'ar');

    const warnings = getChangedSharedLinksReport(draft, published, 'ar');
    expect(warnings).toHaveLength(1);
    expect(warnings[0]?.linkId).toBe('social.facebook');
    expect(warnings[0]?.warningAr).toContain('في الفوتر سيظهر في كل الصفحات العربية');

    const validation = validateLayoutEditorialLinks(draft, 'ar');
    expect(validation.valid).toBe(true);
  });
});
