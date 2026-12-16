// Never store course media, API responses or signed-in pages.
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.mode !== 'navigate' || request.method !== 'GET' ||
      url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  event.respondWith(fetch(request).catch(() => new Response(
    '<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>أكاديمية بوصلة</title>' +
    '<body style="margin:0;display:grid;place-items:center;min-height:100svh;background:#0c1444;color:white;font:18px system-ui;text-align:center">' +
    '<main style="padding:24px"><strong>أكاديمية بوصلة</strong><h1>الاتصال انقطع</h1><p>اتأكد من الإنترنت وجرّب تاني.</p>' +
    '<a href="" style="display:inline-block;color:white;padding:12px 28px;background:#5e22dc;border-radius:10px">إعادة المحاولة</a></main></body></html>',
    { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } }
  )));
});
