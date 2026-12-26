import { ApiError, apiFetch, API_BASE_URL, ensureCsrfToken } from './api';

const mib = 1024 * 1024;
// Fewer requests for large files. Persisted sessions always keep their original boundaries.
const defaultChunkSize = 4 * mib;
type UploadIssue = { status: number; detail?: string };
export function uploadIssueText(issue: UploadIssue | undefined, isEn: boolean) {
  switch (issue?.status) {
    case 400: return issue.detail || (isEn ? 'Check the file and storage quota.' : 'راجع حجم الملف والمساحة المتاحة.');
    case 401:
    case 403: return isEn ? 'Check your sign-in and upload permission.' : 'راجع تسجيل الدخول وصلاحية رفع الفيديو.';
    case 413: return isEn ? 'Server rejected the upload size (413).' : 'السيرفر رفض حجم طلب الرفع (413).';
    case 429: return isEn ? 'Too many requests. Resume in a minute.' : 'طلبات كتير في وقت قصير. استكمل الرفع بعد دقيقة.';
    case 507: return isEn ? 'Server storage is full.' : 'مساحة التخزين على السيرفر ممتلئة.';
    default: return (isEn ? 'Retry to resume the upload.' : 'اضغط إعادة المحاولة لاستكمال الرفع.') +
      (issue?.status ? ' (' + issue.status + ')' : '');
  }
}

function retryDelay(response: Response | null, attempt: number) {
  const header = response?.headers.get('Retry-After');
  const fallback = 1000 * 2 ** attempt;
  if (!header) return fallback;
  const ms = /^\d+$/.test(header) ? Number(header) * 1000 : Date.parse(header) - Date.now();
  return Number.isFinite(ms) ? Math.max(fallback, ms) : fallback;
}
const lifetime = 48 * 60 * 60 * 1000;
export type VideoJob = {
  owner: string; scope: string; localId: string; file: File; titleAr: string;
  sectionId?: string; sectionName?: string; sessionId?: string; videoAssetId?: string;
  started: number; fileSize: number; temporary?: boolean;
};
type Progress = { job: VideoJob; percent: number; failed?: boolean; issue?: UploadIssue; retrySeconds?: number };
type Notify = (name: string, result: 'success' | 'error' | 'temporary') => void;
const listeners = new Set<(data: Progress) => void>();
const active = new Map<string, Progress>();
const cancelled = new Set<string>();
let owner = '';
let notify: Notify | undefined;
let channel: BroadcastChannel | undefined;
let pending: Promise<void> = Promise.resolve();

function receive(data: Progress) {
  if (data.job.owner !== owner) return;
  active.set(data.job.localId, data);
  listeners.forEach(listener => listener(data));
}
function emit(data: Progress) {
  receive(data);
  if (!data.job.temporary && (data.percent === 100 || data.failed)) channel?.postMessage(data);
}

let database: Promise<IDBDatabase> | undefined;
function open() {
  return database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('bosla-video-uploads', 1);
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore('jobs', { keyPath: 'localId' });
      store.createIndex('owner', 'owner');
      store.createIndex('started', 'started');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function storeJob(job: VideoJob | string) {
  const db = await open();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('jobs', 'readwrite');
    const store = tx.objectStore('jobs');
    if (typeof job === 'string') store.delete(job);
    else store.put(job);
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
}
async function loadJobs(userId: string): Promise<VideoJob[]> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const store = db.transaction('jobs', 'readwrite').objectStore('jobs');
    const old = store.index('started').openCursor(IDBKeyRange.upperBound(Date.now() - lifetime));
    old.onsuccess = () => {
      if (old.result) { old.result.delete(); old.result.continue(); }
    };
    const request = store.index('owner').getAll(userId);
    request.onsuccess = () => resolve((request.result as VideoJob[]).filter(j => Date.now() - j.started < lifetime));
    request.onerror = () => reject(request.error);
  });
}
export function observeUploads(userId: string, scope: string, listener: (data: Progress) => void) {
  const handle = (data: Progress) => {
    if (data.job.owner === userId && data.job.scope === scope) listener(data);
  };
  listeners.add(handle);
  active.forEach(handle);
  return () => { listeners.delete(handle); };
}
export function forgetUpload(id: string) {
  cancelled.add(id);
  active.delete(id);
  void storeJob(id).catch(() => {});
}
async function save(job: VideoJob) {
  try { await storeJob(job); }
  catch {
    if (!job.temporary) notify?.(job.file.name, 'temporary');
    job.temporary = true;
  }
}
type Asset = { id?: string; videoAssetId?: string };
type Session = { status: string; receivedChunks: number[]; chunkSizeBytes: number;
  totalBytes: number; videoAsset?: Asset | null; };
const base = '/instructor/videos/uploads';
async function transfer(job: VideoJob, chunkSize = defaultChunkSize): Promise<void> {
  const stopped = () => job.owner !== owner || cancelled.has(job.localId);
  if (stopped()) return;
  if (job.videoAssetId) { receive({ job, percent: 100 }); return; }
  const report = (percent: number) => emit({ job: { ...job }, percent });
  report(1);
  try {
    let session: Session | undefined;
    if (job.sessionId) {
      session = await apiFetch<Session>(base + '/' + job.sessionId);
      if (stopped()) return;
      if (session.status === 'CANCELLED') { forgetUpload(job.localId); return; }
      if (session.status === 'EXPIRED') { job.sessionId = undefined; session = undefined; }
      if (session && session.totalBytes !== job.file.size) throw Error('File size mismatch');
    }
    let size = session?.chunkSizeBytes ?? chunkSize;
    if (!job.sessionId) {
      const init = await apiFetch<{ sessionId: string; chunkSizeBytes: number }>(base + '/initiate', {
        method: 'POST', body: JSON.stringify({ titleAr: job.titleAr, filename: job.file.name,
          mimeType: job.file.type || 'video/mp4', totalBytes: job.file.size, chunkSizeBytes: chunkSize }),
      });
      if (stopped()) return;
      job.sessionId = init.sessionId;
      size = init.chunkSizeBytes || chunkSize;
      if (!job.sessionId) throw Error('Missing session');
      await save(job);
      report(1);
    }
    const url = base + '/' + job.sessionId;
    const total = Math.ceil(job.file.size / size);
    const received = new Set(session?.receivedChunks ?? []);
    let csrf = await ensureCsrfToken();
    for (let i = 0; i < total && !session?.videoAsset; i++) {
      if (stopped()) return;
      if (received.has(i)) continue;
      const sendChunk = () => fetch(API_BASE_URL + url + '/chunk?chunkIndex=' + i, {
        method: 'POST', credentials: 'include', body: job.file.slice(i * size, (i + 1) * size),
        headers: { 'Content-Type': 'application/octet-stream', 'X-Chunk-Index': String(i),
          ...(csrf ? { 'X-CSRF-Token': csrf } : {}) },
      });
      for (let attempt = 0; ; attempt++) {
        if (stopped()) return;
        const response = await sendChunk().catch(() => null);
        if (response?.ok) break;
        if (stopped()) return;
        const status = response?.status ?? 0;
        // Some reverse proxies accept only 1 MiB. Never re-slice a partially received upload.
        if (status === 413 && i === 0 && !received.size && size > mib && chunkSize > mib) {
          await apiFetch(url + '/cancel', { method: 'POST' });
          if (stopped()) return;
          job.sessionId = undefined;
          await save(job);
          return transfer(job, mib);
        }
        const transient = !response || status === 408 || status === 429 || status >= 500;
        const delay = retryDelay(response, attempt);
        if (!transient || attempt >= 6 || delay > 300_000 || !navigator.onLine) {
          throw new ApiError(status, 'Chunk unavailable');
        }
        emit({ job: { ...job }, percent: active.get(job.localId)?.percent ?? 1,
          retrySeconds: Math.ceil(delay / 1000) });
        await new Promise(resolve => window.setTimeout(resolve, delay));
        if (stopped()) return;
        csrf = await ensureCsrfToken();
      }
      if (stopped()) return;
      received.add(i);
      report(Math.max(1, Math.round(received.size / total * 98)));
    }
    if (stopped()) return;
    const asset = session?.videoAsset ?? await apiFetch<Asset>(url + '/complete', {
      method: 'POST', body: JSON.stringify({ titleAr: job.titleAr }),
    });
    if (stopped()) return;
    job.videoAssetId = asset.id ?? asset.videoAssetId;
    if (!job.videoAssetId) throw Error('Missing video');
    // Retain just the receipt while the server transcodes the video.
    job.file = new File([], job.file.name);
    await save(job);
    if (stopped()) return;
    report(100);
    notify?.(job.file.name, 'success');
  } catch (error) {
    if (stopped()) return;
    const issue = error instanceof ApiError
      ? { status: error.status, detail: error.status === 400 ? error.message : undefined }
      : undefined;
    emit({ job, percent: active.get(job.localId)?.percent ?? 0, failed: true, issue });
    notify?.(job.file.name, 'error');
  }
}
function enqueue(jobs: VideoJob[]) {
  for (const job of jobs) {
    const run = async () => {
      if (!navigator.locks || job.temporary) return transfer(job);
      await navigator.locks.request('bosla-upload-' + job.localId, async () => {
        if (job.owner !== owner || cancelled.has(job.localId)) return;
        const db = await open();
        const record = await new Promise<VideoJob | undefined>((resolve, reject) => {
          const req = db.transaction('jobs').objectStore('jobs').get(job.localId);
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        });
        if (record) await transfer(record);
      });
    };
    pending = pending.then(run).catch(() => emit({ job, percent: 0, failed: true }));
  }
  return pending;
}
export async function startUploads(jobs: VideoJob[]) {
  if (!jobs.length || owner !== jobs[0].owner) return;
  await Promise.all(jobs.map(async job => {
    cancelled.delete(job.localId);
    await save(job);
    if (!cancelled.has(job.localId)) receive({ job, percent: 1 });
  }));
  return enqueue(jobs);
}
export function watchAccount(userId: string, handler: Notify) {
  owner = userId;
  notify = handler;
  if (typeof BroadcastChannel !== 'undefined') {
    channel = new BroadcastChannel('bosla-video-status');
    channel.onmessage = e => receive(e.data);
  }
  let alive = true;
  const resume = async () => {
    const jobs = await loadJobs(userId).catch(() => []);
    if (!alive) return;
    await enqueue(jobs.filter(j => !active.has(j.localId) || active.get(j.localId)?.failed)
      .sort((a,b) => a.started - b.started));
  };
  void resume();
  window.addEventListener('online', resume);
  return () => {
    alive = false; owner = ''; notify = undefined;
    active.clear(); channel?.close(); channel = undefined;
    window.removeEventListener('online', resume);
  };
}
