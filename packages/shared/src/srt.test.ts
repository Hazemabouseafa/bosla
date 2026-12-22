import { describe, expect, it } from 'vitest';
import { parseSrt } from './srt';

describe('SRT lesson subtitles', () => {
  it('handles BOM, Windows newlines, Arabic, multiple lines and numbered or plain cues', () => {
    const result = parseSrt('\uFEFF1\r\n00:00:00,000 --> 00:00:01,234\r\nبوصلة\r\nAcademy\r\n\r\n00:00:02.000 --> 00:00:03.000\nNext');
    expect(result.cues).toHaveLength(2);
    expect(result.vtt).toContain('WEBVTT\n\n00:00:00.000 --> 00:00:01.234\nبوصلة\nAcademy');
  });
  it('escapes unknown markup', () => {
    expect(parseSrt('00:00:01,000 --> 00:00:02,000\n<x>').vtt).toContain('&lt;x&gt;');
  });
  it.each(['', '1\ninvalid', '00:65:00,000 --> 00:66:00,000\ntext',
    '00:00:02,000 --> 00:00:01,000\ntext', '00:00:00,000 --> 00:00:03,000',
    '00:00:01,000 --> 00:00:02,000\ntext\n\n2\nbad\ncaption'])('rejects malformed input %#', input => {
      expect(() => parseSrt(input)).toThrow();
    });
});
