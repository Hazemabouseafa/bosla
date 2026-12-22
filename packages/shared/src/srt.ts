export function parseSrt(input: string) {
  if (!input || input.length > 1_000_000 || input.includes('\0') || input.includes('\uFFFD')) throw Error('SRT_ENCODING');
  const blocks = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim().split(/\n[ \t]*\n+/);
  const time = (stamp: string) => {
    const [h, m, s, ms] = stamp.split(/[:,.]/).map(Number);
    return ((h * 60 + m) * 60 + s) * 1000 + ms;
  };
  let previous = -1;
  const cues = blocks.map((block, index) => {
    const lines = block.trim().split('\n');
    if (/^\d+$/.test(lines[0]?.trim())) lines.shift();
    const match = lines.shift()?.trim().match(/^(\d\d:[0-5]\d:[0-5]\d[,.]\d{3})\s+-->\s+(\d\d:[0-5]\d:[0-5]\d[,.]\d{3})$/);
    const text = lines.join('\n').replace(/<\/?(?:i|b|u)>/gi, '').trim();
    if (!match || !text || text.includes('-->') || time(match[1]) < previous || time(match[2]) <= time(match[1])) {
      throw Error('SRT_CUE_' + (index + 1));
    }
    previous = time(match[1]);
    return { start: match[1].replace(',', '.'), end: match[2].replace(',', '.'), text };
  });
  const vtt = 'WEBVTT\n\n' + cues.map(cue =>
    cue.start + ' --> ' + cue.end + '\n' + cue.text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  ).join('\n\n') + '\n';
  if (vtt.length > 2_000_000) throw Error('SRT_SIZE');
  return { cues, vtt };
}
