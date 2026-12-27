export class EasykashCheckoutError extends Error {}

const errors = {
  format: 'صيغة رابط الدفع من EasyKash غير صالحة',
  protocol: 'رابط EasyKash لا يستخدم اتصال HTTPS آمنًا',
  host: 'نطاق رابط الدفع من EasyKash غير معتمد',
  authority: 'رابط EasyKash يحتوي على منفذ أو بيانات دخول غير مسموح بها',
  destination: 'رابط EasyKash لا يتضمن وجهة دفع صالحة',
};

export function isCheckoutUrlFailure(message: string): boolean {
  return Object.values(errors).includes(message);
}

// Only use for redirectUrl from the server-to-server Direct Pay response.
// Keep the provider's exact path, query and hash, including signed parameters.
export function easykashCheckoutUrl(value: unknown): string {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text || text.includes('\\') || Array.from(text).some(char => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)) throw new EasykashCheckoutError(errors.format);
  const custom = process.env.EASYKASH_ALLOWED_CHECKOUT_HOST?.trim().toLowerCase();
  const official = ['easykash.net', 'www.easykash.net'];
  let url: URL;
  try {
    const input = /^(?:www\.)?easykash\.net\//i.test(text) ? 'https://' + text : text;
    url = input.startsWith('/') ? new URL(input, 'https://www.easykash.net') : new URL(input);
  } catch {
    throw new EasykashCheckoutError(errors.format);
  }
  if (url.protocol !== 'https:') throw new EasykashCheckoutError(errors.protocol);
  if (url.username || url.password || url.port) throw new EasykashCheckoutError(errors.authority);
  if (!official.includes(url.hostname) && url.hostname !== custom) throw new EasykashCheckoutError(errors.host);

  // The documentation shows one example path. Accept versioned and SPA checkout routes.
  const route = url.pathname === '/' && url.hash.startsWith('#/') ? url.hash.slice(1) : url.pathname;
  const [path, query] = (route + url.search).split('?');
  const segments = path.split('/').filter(Boolean);
  if (/^(ar|en)$/i.test(segments[0])) segments.shift();
  const page = segments.shift() ?? '';
  const paymentPage = /^(direct[-_]?pay(?:ment)?|pay(?:ment)?|checkout)(?:[-_]?v?\d+)?$/i;
  const hasParameters = query && Array.from(new URLSearchParams(query).values()).some(Boolean);
  if (!paymentPage.test(page) || (!segments.length && !hasParameters) ||
      segments.some(segment => /^(redirect|logout|login)$/i.test(segment))) {
    throw new EasykashCheckoutError(errors.destination);
  }
  return url.href;
}
