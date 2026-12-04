import { describe, expect, it } from 'vitest';
import {
  BOSLA_CANONICAL_POLICIES,
  BOSLA_POLICY_IMPORT_VERSION,
  BOSLA_POLICY_SLUGS,
  buildNonDestructivePolicyUpsertPlan,
  formatBoslaPolicyBody,
  parseBoslaPolicyBody,
  sanitizeLiveEditorConfig,
  sanitizeLiveEditorMultilineString,
} from './index';

describe('BOSLA Canonical Policies, Multiline Sanitization & Non-Destructive Import', () => {
  it('preserves exact verbatim Arabic numbers, clauses, and business metadata across all three policies', () => {
    const privacyBody = formatBoslaPolicyBody('privacy', 'ar');
    const termsBody = formatBoslaPolicyBody('terms', 'ar');
    const refundBody = formatBoslaPolicyBody('return-refund', 'ar');

    expect(BOSLA_CANONICAL_POLICIES.privacy.titleAr).toBe(
      'سياسة الخصوصية — أكاديمية بوصلة (Bosla Academy)',
    );
    expect(BOSLA_CANONICAL_POLICIES.terms.titleAr).toBe(
      'الشروط والأحكام — أكاديمية بوصلة (Bosla Academy)',
    );
    expect(BOSLA_CANONICAL_POLICIES['return-refund'].titleAr).toBe(
      'سياسة الاستبدال والاسترجاع — أكاديمية بوصلة (Bosla Academy)',
    );

    for (const body of [privacyBody, termsBody, refundBody]) {
      expect(body).toContain('01001226683');
      expect(body).toContain('رقم التسجيل الضريبي: 508726530');
      expect(body).toContain('الموقع: Cairo, Egypt');
      expect(body).toContain('bosla.academy');
    }

    expect(refundBody).toContain('خلال 5 أيام عمل من تاريخ الطلب');

    const parsedRefund = parseBoslaPolicyBody(refundBody);
    expect(parsedRefund.clauses).toHaveLength(5);
    expect(parsedRefund.metaHeading).toBe('بيانات النشاط:');
    expect(parsedRefund.metaLines).toEqual([
      'رقم التسجيل الضريبي: 508726530',
      'الموقع: Cairo, Egypt',
    ]);
  });

  it('preserves newlines in policy & CMS multiline fields while stripping XSS scripts', () => {
    const raw =
      'البند الأول <script>alert(1)</script>\nالبند الثاني\n\nبيانات النشاط:\nرقم التسجيل الضريبي: 508726530';
    const cleaned = sanitizeLiveEditorMultilineString(raw);
    expect(cleaned).toBe(
      'البند الأول\nالبند الثاني\n\nبيانات النشاط:\nرقم التسجيل الضريبي: 508726530',
    );

    const cfg = sanitizeLiveEditorConfig({
      policyContent: {
        titleAr: 'عنوان',
        bodyAr: raw,
        bodyEn: 'Line 1\nLine 2',
      },
      sections: {
        bodyAr: raw,
      },
    });
    expect(cfg.policyContent.bodyAr).toContain('\nالبند الثاني\n\nبيانات النشاط:');
    expect(cfg.sections.bodyAr).toContain('\nالبند الثاني');
  });

  it('implements repeatable non-destructive import that upgrades untouched legacy boilerplate once and never overwrites admin edits', () => {
    for (const slug of BOSLA_POLICY_SLUGS) {
      const createdPlan = buildNonDestructivePolicyUpsertPlan(slug, null);
      expect(createdPlan.action).toBe('create');
      expect(createdPlan.createData?.sections.enReviewStatus).toBe('PENDING_REVIEW');
      expect(createdPlan.createData?.sections.policyImportVersion).toBe(
        BOSLA_POLICY_IMPORT_VERSION,
      );
    }

    // Legacy untouched placeholder in privacy -> upgrades cleanly
    const legacyPrivacyPlan = buildNonDestructivePolicyUpsertPlan('privacy', {
      slug: 'privacy',
      titleAr: 'سياسة الخصوصية',
      sections: {
        bodyAr:
          'تلتزم أكاديمية بوصلة بحماية خصوصية بياناتك الشخصية والتعليمية. نستخدم أعلى معايير التشفير والحماية لبيانات الحساب ولا نشارك بياناتك مع أطراف خارجية غير مصرح لها.',
      },
    });
    expect(legacyPrivacyPlan.action).toBe('upgrade_legacy');
    expect(String(legacyPrivacyPlan.updateData?.sections?.bodyAr)).toContain('508726530');

    // Admin-edited row -> NEVER overwritten on repeat imports!
    const adminEditedPlan = buildNonDestructivePolicyUpsertPlan('return-refund', {
      slug: 'return-refund',
      titleAr: 'سياسة استرداد مخصصة من المدير',
      titleEn: 'Custom Admin Title',
      sections: {
        bodyAr: 'نص مخصص من المدير لا يجوز مسحه',
        bodyEn: 'Custom admin EN body',
        policyImportVersion: BOSLA_POLICY_IMPORT_VERSION,
        adminEditedAr: true,
        adminEditedEn: true,
      },
    });
    expect(adminEditedPlan.action).toBe('skip');
  });
});
