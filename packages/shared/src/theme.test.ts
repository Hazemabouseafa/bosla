import { describe, expect, it } from 'vitest';
import {
  BOSLA_FONT_KEYS,
  BOSLA_NAVY_PALETTE_TOKENS,
  normalizeBoslaFontKey,
  resolveBoslaThemeConfig,
  resolveBoslaTypographyConfig,
} from './theme';

describe('BOSLA Navy Tokens & Curated Typography System', () => {
  it('enforces exact official BOSLA Navy identity palette tokens', () => {
    expect(BOSLA_NAVY_PALETTE_TOKENS.primaryNavy).toBe('#0C1444');
    expect(BOSLA_NAVY_PALETTE_TOKENS.deepNavy).toBe('#080F3A');
    expect(BOSLA_NAVY_PALETTE_TOKENS.surfaceNavy).toBe('#142660');
    expect(BOSLA_NAVY_PALETTE_TOKENS.royalPurple).toBe('#5E22DC');
    expect(BOSLA_NAVY_PALETTE_TOKENS.deepPurple).toBe('#3002A5');
    expect(BOSLA_NAVY_PALETTE_TOKENS.softWhite).toBe('#EDEDFD');
    expect(BOSLA_NAVY_PALETTE_TOKENS.white).toBe('#FFFFFF');
  });

  it('defaults typography strictly to IBM Plex Sans Arabic when unconfigured', () => {
    expect(BOSLA_FONT_KEYS).toHaveLength(5);
    const resolved = resolveBoslaTypographyConfig(undefined);
    expect(resolved.headingFont).toBe('IBM_PLEX_SANS_ARABIC');
    expect(resolved.bodyFont).toBe('IBM_PLEX_SANS_ARABIC');
    expect(resolved.headingScale).toBe('standard');
  });

  it('rejects arbitrary or injected font names back to safe allowlisted keys', () => {
    expect(normalizeBoslaFontKey('Cairo')).toBe('CAIRO');
    expect(normalizeBoslaFontKey('Noto Kufi Arabic')).toBe('NOTO_KUFI_ARABIC');
    expect(normalizeBoslaFontKey('Tajawal')).toBe('TAJAWAL');
    expect(normalizeBoslaFontKey('Readex Pro')).toBe('READEX_PRO');
    expect(normalizeBoslaFontKey('Comic Sans</style><script>')).toBe('IBM_PLEX_SANS_ARABIC');
  });

  it('constrains Live Editor color theme resolution strictly to approved Navy & Purple palette presets', () => {
    const clean = resolveBoslaThemeConfig({
      presetId: 'bosla-navy-midnight',
      primaryNavy: '#FFFFFF', // attempt contrast-breaking override
      royalPurple: '#FFFF00', // attempt invalid neon override
    });
    expect(clean.presetId).toBe('bosla-navy-midnight');
    expect(clean.primaryNavy).toBe('#0A113B');
    expect(clean.royalPurple).toBe('#5E22DC');
  });

  it('validates custom uploaded font specs and rejects unsafe CSS or external URLs', () => {
    const resolved = resolveBoslaTypographyConfig({
      headingFont: 'CAIRO',
      bodyFont: 'TAJAWAL',
      customHeadingFont: {
        id: 'font-brand-1',
        displayName: 'Bosla Display</style>',
        familyName: 'BoslaCustom_font1',
        url: '/api/v1/media/fonts/font-brand-1.woff2',
        format: 'woff2',
      },
      customBodyFont: {
        id: 'bad-external',
        displayName: 'Evil Font',
        familyName: 'Evil;body{display:none}',
        url: 'https://evil.example/font.woff2',
        format: 'woff2',
      },
    });
    expect(resolved.customHeadingFont).toEqual({
      id: 'font-brand-1',
      displayName: 'Bosla Display/style',
      familyName: 'BoslaCustom_font1',
      url: '/api/v1/media/fonts/font-brand-1.woff2',
      format: 'woff2',
    });
    expect(resolved.customBodyFont).toBeNull();
    expect(resolved.uploadedFonts).toHaveLength(1);
  });
});
