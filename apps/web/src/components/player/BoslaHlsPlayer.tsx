'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import styles from './Player.module.css';
import {
  AlertTriangle,
  Captions,
  Gauge,
  Loader2,
  Maximize,
  Minimize,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Settings,
  Volume2,
  VolumeX,
  Wrench,
} from 'lucide-react';
import { apiFetch, API_BASE_URL } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { learningDictAr, learningDictEn, type LearningDictKey } from '@/i18n/dictionaries/learning';
import { useI18n } from '@/i18n/I18nProvider';
import { Button } from '@/components/ui/primitives';

interface PlaybackSessionResponse {
  token?: string;
  sessionToken?: string;
  playbackSessionId?: string;
  refreshAfterSeconds?: number;
  expiresInSeconds?: number;
  lessonId: string;
  manifestUrl?: string;
  masterPlaylistUrl?: string;
  preferredPlaybackRate?: number;
  watermark?: {
    enabled?: boolean;
    text?: string;
    opacity?: number;
    moveIntervalSeconds?: number;
    fullName?: string;
    identifier?: string;
    sessionShortId?: string;
  };
  captions?: CaptionTrackItem[];
}

interface CaptionTrackItem {
  id: string;
  language?: string;
  languageCode?: string;
  labelAr: string;
  labelEn?: string | null;
  format?: string;
  isDefault?: boolean;
  status?: string;
  url?: string;
  vttEndpointUrl?: string;
}

interface ReadinessResponse {
  lessonId: string;
  hasVideo: boolean;
  videoAssetId?: string;
  status: string;
  readyForPlayback: boolean;
  masterPlaylistExists?: boolean;
  durationSeconds?: number;
  availableQualities?: string[];
  failureReason?: string | null;
  stageLabelAr: string;
  stageLabelEn?: string | null;
}

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 2] as const;
const MAX_AUTO_RECOVERY_ATTEMPTS = 3;
const isPreparing = (status?: string | null) => ['QUEUED', 'UPLOADED_QUEUED', 'PROCESSING', 'INITIATED'].includes(status ?? '');

function readPlayerSetting(key: string) {
  try { return localStorage.getItem(key); } catch { return null; }
}

function savePlayerSetting(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* Private browsing can block storage. */ }
}

export function BoslaHlsPlayer({
  lessonId,
  playbackMode = 'lesson',
  catalogPreview = false,
  onPlaybackFailure,
  draftPreview = false,
  startPlaying = false,
  courseId,
  posterUrl,
  videoAssetId,
  initialVideoStatus,
  canRetranscode = false,
  initialWatchedSeconds: resumeAtMount = 0,
  durationSeconds = 0,
  seekToSeconds = null,
  seekTriggerKey = 0,
  markers = [],
  chapterText = '',
  onProgressSaved,
  onTimeChange,
  onIntroEnded,
  nextVideo,
}: {
  lessonId: string;
  playbackMode?: 'lesson' | 'intro';
  catalogPreview?: boolean;
  onPlaybackFailure?: () => void;
  draftPreview?: boolean;
  startPlaying?: boolean;
  courseId?: string;
  posterUrl?: string | null;
  videoAssetId?: string | null;
  initialVideoStatus?: string | null;
  canRetranscode?: boolean;
  initialWatchedSeconds?: number;
  durationSeconds?: number;
  seekToSeconds?: number | null;
  seekTriggerKey?: number;
  markers?: {at:number;text:string}[];
  chapterText?: string;
  onProgressSaved?: (payload: any) => void;
  onTimeChange?: (currentSeconds: number, totalDurationSeconds: number) => void;
  onIntroEnded?: () => void;
  nextVideo?: { id: string; title: string; play: () => void };
}) {
  const [initialWatchedSeconds] = useState(resumeAtMount);
  const { user } = useAuth();
  const { isEn, t: translate, pick, formatNumber, formatApiError } = useI18n();
  const t = (key: LearningDictKey) => {
    const value = translate(key);
    return value && value !== key ? value : (isEn ? learningDictEn : learningDictAr)[key];
  };
  const i18nRef = useRef({ isEn, formatNumber, formatApiError });
  i18nRef.current = { isEn, formatNumber, formatApiError };
  const containerRef = useRef<HTMLDivElement | null>(null);
  const attemptedStart = useRef(false);
  const introQuery = draftPreview ? '?draft=1' : '';
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const initializationRef = useRef(0);

  const [session, setSession] = useState<PlaybackSessionResponse | null>(null);
  const sessionTokenRef = useRef<string | null>(null);
  const playbackSessionIdRef = useRef<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [recoveringMessage, setRecoveringMessage] = useState<string | null>(null);
  const [retranscoding, setRetranscoding] = useState(false);

  // Readiness state (distinguishes "اكتمل الرفع" vs "جاهز للتشغيل")
  const [readiness, setReadiness] = useState<ReadinessResponse | null>(null);
  const resolvedVideoAssetId = readiness?.videoAssetId || videoAssetId || null;

  const [idle, setIdle] = useState(false);
  const hideTimer = useRef<number | undefined>(undefined);
  const revealControls = useCallback(() => {
    window.clearTimeout(hideTimer.current);
    setIdle(false);
    hideTimer.current = window.setTimeout(() => setIdle(true), 3200);
  }, []);
  useEffect(() => () => window.clearTimeout(hideTimer.current), []);

  const [upNext, setUpNext] = useState<string | null>(null);
  const [remaining, setRemaining] = useState(5);
  const nextRef = useRef(nextVideo);
  useEffect(() => { nextRef.current = nextVideo; }, [nextVideo]);
  useEffect(() => {
    if (!upNext || nextVideo?.id !== upNext) return;
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      if (!videoRef.current?.ended) {
        setUpNext(null);
      } else if (remaining > 1) {
        setRemaining(remaining - 1);
      } else {
        window.clearInterval(timer);
        setUpNext(null);
        if (nextRef.current?.id === upNext) nextRef.current.play();
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [upNext, remaining, nextVideo?.id]);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(true);
  const [currentTime, setCurrentTime] = useState(initialWatchedSeconds);
  const lastSavedPositionRef = useRef(initialWatchedSeconds);
  const [totalDuration, setTotalDuration] = useState(durationSeconds);
  const [wmPos, setWmPos] = useState<{ top: string; right: string }>({
    top: '14%',
    right: '10%',
  });

  // Quality selector state (-1 = Auto)
  const [levels, setLevels] = useState<Array<{ index: number; height: number; bitrate: number }>>(
    [],
  );
  const [selectedLevel, setSelectedLevel] = useState<number>(-1);
  const [activeAutoHeight, setActiveAutoHeight] = useState<number | null>(null);

  // Playback speed state
  const [playbackRate, setPlaybackRate] = useState<number>(1);

  // Subtitles / Captions state
  const [captions, setCaptions] = useState<CaptionTrackItem[]>([]);
  const [activeCaptionId, setActiveCaptionId] = useState<string | 'off'>('off');

  // Resume prompt banner
  const [showResumeBanner, setShowResumeBanner] = useState<boolean>(initialWatchedSeconds >= 10);

  const watchedRef = useRef<number>(initialWatchedSeconds);
  const savedPositionRef = useRef<number>(initialWatchedSeconds);
  const watchAccumulatedRef = useRef<number>(0);
  const lastTickEpochRef = useRef<number>(Date.now());
  const rebufferCountRef = useRef<number>(0);
  const recoveryAttemptsRef = useRef<number>(0);
  const clientSessionIdRef = useRef<string>(
    `ps_${lessonId}_${Math.random().toString(36).slice(2, 10)}`,
  );

  // Load persisted player preferences
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const savedSpeed = Number(readPlayerSetting('bosla_player_speed') || '1');
    if (SPEED_OPTIONS.includes(savedSpeed as any)) {
      setPlaybackRate(savedSpeed);
    }
    const savedCaptionLang = readPlayerSetting('bosla_player_caption_lang');
    if (savedCaptionLang === 'off') {
      setActiveCaptionId('off');
    }
  }, []);

  const syncProgress = useCallback(
    async (completed = false, overridePos?: number, resetPosition = false) => {
      if (catalogPreview || !user || playbackMode === 'intro') return;
      const vid = videoRef.current;
      const currentPos =
        overridePos !== undefined ? overridePos : Math.floor(vid?.currentTime ?? 0);
      watchedRef.current = resetPosition ? 0 : Math.max(watchedRef.current, currentPos);
      savedPositionRef.current = currentPos;

      try {
        const res = await apiFetch<any>(`/learning/lessons/${lessonId}/progress`, {
          method: 'POST',
          body: JSON.stringify({
            watchedSeconds: watchedRef.current,
            durationSeconds: Math.max(
              Math.floor(vid?.duration || 0),
              totalDuration || 0,
              watchedRef.current,
              1,
            ),
            isCompleted: completed,
            resetPosition,
            clientEventAt: new Date().toISOString(),
          }),
        });
        onProgressSaved?.(res);
      } catch (err) {
        console.error('[Bosla player] Progress save failed', err);
      }
    },
    [catalogPreview, lessonId, onProgressSaved, playbackMode, totalDuration, user],
  );

  const syncAnalyticsHeartbeat = useCallback(
    async (_completed = false) => {
      if (!user) return;
      const vid = videoRef.current;
      const currentPos = Math.max(0, Math.floor(vid?.currentTime ?? 0));
      const rawDur = vid?.duration && !Number.isNaN(vid.duration) ? Math.floor(vid.duration) : totalDuration;
      const delta = Math.min(60, Math.max(0, Math.floor(watchAccumulatedRef.current)));
      watchAccumulatedRef.current = 0;

      const endpoint =
        playbackMode === 'intro' && courseId
          ? `/learning/courses/${courseId}/intro/playback-heartbeat`
          : `/lessons/${lessonId}/playback-heartbeat`;

      try {
        const res = await apiFetch<{ playbackSessionId?: string }>(endpoint, {
          method: 'POST',
          body: JSON.stringify({
            playbackSessionId: playbackSessionIdRef.current || null,
            activeDeltaSeconds: delta,
            positionSeconds: currentPos,
            durationSeconds: Math.max(0, rawDur || 0),
            isPaused: Boolean(vid?.paused),
            playbackRate,
          }),
        });
        if (res?.playbackSessionId) {
          playbackSessionIdRef.current = res.playbackSessionId;
        }
      } catch {
        // Silent background analytics
      }
    },
    [courseId, lessonId, playbackMode, totalDuration, playbackRate, user],
  );

  const refreshPlaybackToken = useCallback(async (): Promise<string | null> => {
    try {
      const endpoint =
        playbackMode === 'intro' && courseId
          ? `/learning/courses/${courseId}/intro/playback-session/refresh${introQuery}`
          : `/lessons/${lessonId}/playback-session/refresh`;
      const refreshed = await apiFetch<PlaybackSessionResponse>(endpoint, {
        method: 'POST',
        body: JSON.stringify({
          playbackSessionId: playbackSessionIdRef.current || undefined,
        }),
      });
      const nextToken = refreshed?.token || refreshed?.sessionToken || null;
      if (nextToken) {
        sessionTokenRef.current = nextToken;
        if (refreshed?.playbackSessionId) {
          playbackSessionIdRef.current = refreshed.playbackSessionId;
        }
        setSession((prev) =>
          prev
            ? {
                ...prev,
                ...refreshed,
                token: nextToken,
              }
            : refreshed,
        );
        return nextToken;
      }
    } catch {
      // Fall back to existing token or full session re-creation
    }
    return null;
  }, [courseId, introQuery, lessonId, playbackMode]);

  const checkReadiness = useCallback(async (): Promise<ReadinessResponse | null> => {
    try {
      const endpoint =
        playbackMode === 'intro' && courseId
          ? `/learning/courses/${courseId}/intro/playback-readiness${introQuery}`
          : `/learning/lessons/${lessonId}/playback-readiness`;
      const raw = await apiFetch<ReadinessResponse & { playbackReady?: boolean }>(endpoint);
      const res: ReadinessResponse = {
        ...raw,
        readyForPlayback: Boolean(
          raw.readyForPlayback ?? raw.playbackReady ?? raw.status === 'READY',
        ),
      };
      setReadiness(res);
      if (res.durationSeconds && res.durationSeconds > 0) {
        setTotalDuration(res.durationSeconds);
      }
      return res;
    } catch {
      return null;
    }
  }, [courseId, introQuery, lessonId, playbackMode]);

  const initializePlayer = useCallback(
    async (resumePositionSeconds?: number) => {
      const generation = ++initializationRef.current;
      attemptedStart.current = false;
      setLoading(true);
      setError(null);
      setRecoveringMessage(null);
      recoveryAttemptsRef.current = 0;

      if (resumePositionSeconds !== undefined && resumePositionSeconds > 0) {
        savedPositionRef.current = resumePositionSeconds;
      }

      // Step 1: Verify video readiness before attempting playback
      const readyState = await checkReadiness();
      if (generation !== initializationRef.current) return;
      if (readyState && !readyState.readyForPlayback) {
        setLoading(false);
        if (!isPreparing(readyState.status)) {
          setError(
            readyState.failureReason ||
              (i18nRef.current.isEn
                ? 'Unable to prepare video for adaptive playback. You can re-process the video or upload an alternative file.'
                : 'تعذر تجهيز ملف الفيديو للتشغيل التكيفي. يمكنك إعادة تجهيز الفيديو أو رفع نسخة بديلة.'),
          );
        }
        return;
      }

      // Step 2: Issue signed playback session (includes signed captions & watermark)
      try {
        const sessionEndpoint =
          playbackMode === 'intro' && courseId
            ? `/learning/courses/${courseId}/intro/playback-session${introQuery}`
            : `/lessons/${lessonId}/playback-session`;
        const playbackRes = await apiFetch<PlaybackSessionResponse>(sessionEndpoint, {
          method: 'POST',
        });

        if (generation !== initializationRef.current) return;
        const resolvedToken = playbackRes.token || playbackRes.sessionToken || '';
        setSession(playbackRes);
        sessionTokenRef.current = resolvedToken;
        playbackSessionIdRef.current = playbackRes.playbackSessionId || '';

        const rawCaptions = Array.isArray(playbackRes.captions) ? playbackRes.captions : [];
        const readyCaptions: CaptionTrackItem[] = rawCaptions
          .map((c) => {
            const langCode = c.languageCode || c.language || 'ar';
            const srcUrl = c.url || c.vttEndpointUrl || '';
            return {
              id: c.id || langCode,
              language: c.language,
              languageCode: langCode,
              labelAr: c.labelAr,
              labelEn: c.labelEn ?? null,
              format: c.format || 'vtt',
              isDefault: Boolean(c.isDefault),
              status: c.status || 'READY',
              url: srcUrl,
              vttEndpointUrl: srcUrl,
            };
          })
          .filter((c) => c.status !== 'FAILED' && Boolean(c.vttEndpointUrl));
        setCaptions(readyCaptions);
        const savedCaptionLang =
          typeof window !== 'undefined'
            ? readPlayerSetting('bosla_player_caption_lang')
            : null;
        if (savedCaptionLang && savedCaptionLang !== 'off') {
          const match = readyCaptions.find((c) => c.languageCode === savedCaptionLang);
          if (match) setActiveCaptionId(match.id);
        } else if (savedCaptionLang !== 'off') {
          const defTrack = readyCaptions.find((c) => c.isDefault) ?? readyCaptions[0];
          if (defTrack) setActiveCaptionId(defTrack.id);
        }

        const serverPrefRate = playbackRes.preferredPlaybackRate;
        if (typeof serverPrefRate === 'number' && SPEED_OPTIONS.includes(serverPrefRate as any)) {
          setPlaybackRate(serverPrefRate);
          if (typeof window !== 'undefined') {
            savePlayerSetting('bosla_player_speed', String(serverPrefRate));
          }
        }

        const videoEl = videoRef.current;
        if (!videoEl) return;

        const targetStartPos =
          resumePositionSeconds !== undefined
            ? resumePositionSeconds
            : savedPositionRef.current > 0
            ? savedPositionRef.current
            : initialWatchedSeconds;

        const rawMasterUrl = playbackRes.manifestUrl || playbackRes.masterPlaylistUrl || '';
        if (!rawMasterUrl) throw new Error('Missing manifest');
        const fullMasterUrl =
          rawMasterUrl.startsWith('/api/') || /^https?:\/\//i.test(rawMasterUrl)
            ? rawMasterUrl
            : `${API_BASE_URL}${rawMasterUrl}`;

        if (hlsRef.current) {
          hlsRef.current.destroy();
          hlsRef.current = null;
        }

        const attachHls = (startPosition: number, compatibilityMode: boolean) => {
          const hls = new Hls({
            enableWorker: !compatibilityMode,
            startLevel: compatibilityMode ? 0 : -1,
            startPosition: startPosition > 0 ? startPosition : -1,
            lowLatencyMode: false,
            capLevelToPlayerSize: true,
            maxBufferLength: 30,
            backBufferLength: 30,
            manifestLoadingMaxRetry: 3,
            levelLoadingMaxRetry: 3,
            fragLoadingMaxRetry: 4,
            xhrSetup: (xhr, url) => {
              xhr.withCredentials = true;
              const tok = sessionTokenRef.current || resolvedToken;
              if (tok) {
                const streamUrl = new URL(url, window.location.href);
                if (streamUrl.origin !== window.location.origin) throw new Error('Unexpected stream origin');
                streamUrl.searchParams.set('token', tok);
                xhr.open('GET', streamUrl.href, true);
              }
            },
          });
          hlsRef.current = hls;

          hls.on(Hls.Events.MANIFEST_PARSED, (_event, data) => {
            const parsedLevels = (data.levels ?? []).map((lvl, idx) => ({
              index: idx,
              height: lvl.height || 0,
              bitrate: lvl.bitrate || 0,
            }));
            setLevels(parsedLevels);
            const height = Number(readPlayerSetting('bosla_player_height'));
            const selected = !compatibilityMode && height > 0
              ? parsedLevels.find(level => level.height === height)?.index ?? -1 : -1;
            if (selected >= 0) hls.nextLevel = selected;
            setSelectedLevel(selected);

            const preferredRate =
              typeof serverPrefRate === 'number' && SPEED_OPTIONS.includes(serverPrefRate as any)
                ? serverPrefRate
                : typeof window !== 'undefined'
                ? Number(readPlayerSetting('bosla_player_speed') || '1')
                : 1;
            if (SPEED_OPTIONS.includes(preferredRate as any)) {
              setPlaybackRate(preferredRate);
              videoEl.playbackRate = preferredRate;
            }
            setRecoveringMessage(null);
            if (!startPlaying) setLoading(false);
          });

          hls.on(Hls.Events.LEVEL_SWITCHED, (_event, data) => {
            const lvl = hls.levels?.[data.level];
            if (lvl?.height) {
              setActiveAutoHeight(lvl.height);
            }
          });

          hls.on(Hls.Events.ERROR, (_event, data) => {
            if (!data.fatal || hlsRef.current !== hls || generation !== initializationRef.current) return;

            const currentPos = Math.floor(
              videoRef.current?.currentTime || savedPositionRef.current || 0,
            );
            savedPositionRef.current = currentPos;

            if (recoveryAttemptsRef.current < MAX_AUTO_RECOVERY_ATTEMPTS) {
              recoveryAttemptsRef.current += 1;
              const attempt = recoveryAttemptsRef.current;

              if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
                setRecoveringMessage(
                  i18nRef.current.isEn
                    ? `Recovering adaptive stream connection (attempt ${i18nRef.current.formatNumber(attempt)} of ${i18nRef.current.formatNumber(
                        MAX_AUTO_RECOVERY_ATTEMPTS,
                      )})...`
                    : `جارٍ استعادة اتصال البث التلقائي (محاولة ${i18nRef.current.formatNumber(attempt)} من ${i18nRef.current.formatNumber(
                        MAX_AUTO_RECOVERY_ATTEMPTS,
                      )})...`,
                );
                void refreshPlaybackToken().finally(() => {
                  if (hlsRef.current === hls && generation === initializationRef.current) {
                    if (data.details === Hls.ErrorDetails.MANIFEST_LOAD_ERROR || data.details === Hls.ErrorDetails.MANIFEST_LOAD_TIMEOUT) {
                      hls.loadSource(fullMasterUrl);
                    } else {
                      hls.startLoad(currentPos > 0 ? currentPos : -1);
                    }
                  }
                });
                return;
              }

              if (
                !compatibilityMode &&
                (data.type === Hls.ErrorTypes.MEDIA_ERROR ||
                  data.details === Hls.ErrorDetails.INTERNAL_EXCEPTION)
              ) {
                setRecoveringMessage(
                  i18nRef.current.isEn
                    ? 'Retrying playback with compatible settings…'
                    : 'جارٍ إعادة التشغيل بإعدادات متوافقة…',
                );
                const shouldResume = !videoEl.paused;
                window.setTimeout(() => {
                  if (hlsRef.current !== hls || generation !== initializationRef.current) return;
                  hls.destroy();
                  attachHls(currentPos, true);
                  if (shouldResume) void videoEl.play().catch(() => {});
                }, 0);
                return;
              }
            }

            // Bounded recovery exhausted -> surface structured in-player recovery overlay
            setRecoveringMessage(null);
            setLoading(false);
            setError(
              i18nRef.current.isEn
                ? `Video playback stopped. Retry from the same position.`
                : `توقف تشغيل الفيديو. يمكنك إعادة المحاولة من نفس الموضع.`,
            );
          });
          hls.attachMedia(videoEl);
          hls.loadSource(fullMasterUrl);
        };

        if (Hls.isSupported()) {
          attachHls(targetStartPos, false);
        } else if (videoEl.canPlayType('application/vnd.apple.mpegurl')) {
          videoEl.src = fullMasterUrl;
          videoEl.addEventListener(
            'loadedmetadata',
            () => {
              if (targetStartPos > 0) {
                videoEl.currentTime = targetStartPos;
              }
              setLoading(false);
            },
            { once: true },
          );
        } else {
          setError(
            i18nRef.current.isEn
              ? 'Your current browser does not support HLS adaptive streaming.'
              : 'متصفحك الحالي لا يدعم تشغيل البث التكيفي HLS.',
          );
          setLoading(false);
        }
      } catch (err: unknown) {
        if (generation !== initializationRef.current) return;
        const code = err && typeof err === 'object' && 'code' in err && typeof err.code === 'string'
          ? err.code : undefined;
        const message = i18nRef.current.isEn
          ? 'Unable to start video playback. Please retry.'
          : 'تعذر بدء تشغيل الفيديو. حاول مرة أخرى.';
        setError(i18nRef.current.formatApiError(code, message) || message);
        setLoading(false);
      }
    },
    [startPlaying, checkReadiness, courseId, introQuery, initialWatchedSeconds, lessonId, playbackMode, refreshPlaybackToken],
  );

  useEffect(() => {
    lastSavedPositionRef.current = initialWatchedSeconds;
    watchedRef.current = initialWatchedSeconds;
    savedPositionRef.current = initialWatchedSeconds;
    setCurrentTime(initialWatchedSeconds);
    setShowResumeBanner(initialWatchedSeconds >= 10);
    clientSessionIdRef.current = `ps_${lessonId}_${Math.random().toString(36).slice(2, 10)}`;
    watchAccumulatedRef.current = 0;
    rebufferCountRef.current = 0;

    void initializePlayer(initialWatchedSeconds);

    return () => {
      initializationRef.current++;
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };
  }, [lessonId, initialWatchedSeconds, initializePlayer]);

  useEffect(() => {
    if (error) onPlaybackFailure?.();
  }, [error, onPlaybackFailure]);

  // A stalled manifest, media segment or session request must never leave the overlay up indefinitely.
  useEffect(() => {
    if ((!loading && !recoveringMessage) || error) return;
    const timeout = window.setTimeout(() => {
      initializationRef.current++;
      hlsRef.current?.destroy();
      hlsRef.current = null;
      setRecoveringMessage(null);
      setLoading(false);
      setError(i18nRef.current.isEn
        ? 'The video took too long to load. Please retry.'
        : 'استغرق تحميل الفيديو وقتًا طويلًا. حاول مرة أخرى.');
    }, 20000);
    return () => window.clearTimeout(timeout);
  }, [loading, Boolean(recoveringMessage), error]);

  // Poll readiness automatically while video is UPLOADED_QUEUED or PROCESSING
  useEffect(() => {
    const status = readiness?.status || initialVideoStatus;
    if (
      readiness?.readyForPlayback ||
      !isPreparing(status)
    ) {
      return;
    }

    const timer = window.setInterval(async () => {
      const updated = await checkReadiness();
      if (updated?.readyForPlayback) {
        window.clearInterval(timer);
        void initializePlayer(savedPositionRef.current);
      } else if (updated?.status === 'FAILED') {
        window.clearInterval(timer);
        setError(
          updated.failureReason ||
            (i18nRef.current.isEn
              ? 'Unable to prepare video for playback. You can click Re-process Video.'
              : 'تعذر تجهيز الفيديو للتشغيل. يمكنك الضغط على إعادة تجهيز الفيديو.'),
        );
      }
    }, 2500);

    return () => window.clearInterval(timer);
  }, [readiness?.status, readiness?.readyForPlayback, initialVideoStatus, checkReadiness, initializePlayer]);

  const [offline, setOffline] = useState(false);
  const interrupted = useRef(false);
  const tapTimer = useRef<number | undefined>(undefined);
  const [repeat,setRepeat] = useState<{a:number;b?:number}>();
  // Sample low-resolution thumbnails only from already decoded frames. Never seek or fetch
  // extra segments for hovering. The bounded frame set lives only for this player instance.
  const frames=useRef(new Map<number,HTMLCanvasElement>());
  const thumb=useRef<HTMLCanvasElement>(null);
  const frameInterval=Math.max(1,Math.ceil(totalDuration/72));
  const [hover,setHover] = useState<number>();
  const previewFrame=hover===undefined?undefined:frames.current.get(Math.floor(hover/frameInterval));
  useEffect(()=>{
    if(previewFrame&&thumb.current)thumb.current.getContext('2d')?.drawImage(previewFrame,0,0);
  },[previewFrame]);
  useEffect(()=>{
    frames.current.clear();
    setRepeat(undefined);
  },[lessonId,videoAssetId,frameInterval]);
  const gesture = useRef<{x:number;y:number;start:number}|undefined>(undefined);
  const ignoreTapUntil = useRef(0);
  const chapters = chapterText.split(/\r?\n/).flatMap(line=>{
    const m=line.trim().match(/^(?:(\d{1,2}):)?(\d{1,3}):([0-5]\d)\s+(.+)$/);
    return m?[{at:Number(m[1]||0)*3600+Number(m[2])*60+Number(m[3]),title:m[4]!}]:[];
  }).sort((a,b)=>a.at-b.at);
  const introEnd=chapters.find(ch=>/^(نهاية المقدمة|end intro)$/i.test(ch.title.trim()))?.at;
  const tapSide = useRef(0);
  const touch = useRef(false);
  const handleVideoTap = (event: React.MouseEvent<HTMLVideoElement>) => {
    if (performance.now() < ignoreTapUntil.current) return;
    if (!touch.current || !isPlaying) { togglePlay(); return; }
    const box = event.currentTarget.getBoundingClientRect();
    const ratio = (event.clientX - box.left) / box.width;
    const side = ratio < 0.38 ? -1 : ratio > 0.62 ? 1 : 0;
    window.clearTimeout(tapTimer.current);
    if (!side) { tapSide.current = 0; togglePlay(); return; }
    if (tapSide.current === side) {
      tapSide.current = 0;
      seekBy(side * 10);
      return;
    }
    tapSide.current = side;
    tapTimer.current = window.setTimeout(() => {
      tapSide.current = 0;
      togglePlay();
    }, 300);
  };
  useEffect(() => () => window.clearTimeout(tapTimer.current), []);
  useEffect(() => {
    const disconnected = () => {
      interrupted.current = Boolean(videoRef.current && !videoRef.current.paused);
      setOffline(true);
    };
    const reconnected = () => {
      setOffline(false);
      const video = videoRef.current;
      if (error || (interrupted.current && video && !video.ended && video.readyState < 2)) {
        const resume = interrupted.current;
        const at = Math.floor(video?.currentTime || savedPositionRef.current || 0);
        void initializePlayer(at).then(() => {
          if (resume && video === videoRef.current) void video?.play().catch(() => {});
        });
      }
      interrupted.current = false;
    };
    if (!navigator.onLine) setOffline(true);
    window.addEventListener('offline', disconnected);
    window.addEventListener('online', reconnected);
    return () => {
      window.removeEventListener('offline', disconnected);
      window.removeEventListener('online', reconnected);
    };
  }, [error, initializePlayer]);

  const handleManualRetry = async () => {
    const pos = Math.floor(videoRef.current?.currentTime || savedPositionRef.current || 0);
    await initializePlayer(pos);
  };

  const handleRetranscode = async () => {
    if (!resolvedVideoAssetId || retranscoding) return;
    setRetranscoding(true);
    setError(null);
    try {
      await apiFetch(`/instructor/videos/${resolvedVideoAssetId}/retranscode`, {
        method: 'POST',
      });
      await checkReadiness();
    } catch (err: any) {
      setError(
        formatApiError(
          err,
          isEn ? 'Unable to start video re-processing.' : 'تعذر بدء إعادة تجهيز الفيديو.',
        ),
      );
    } finally {
      setRetranscoding(false);
    }
  };

  // Keep session renewal independent of progress updates and parent renders.
  useEffect(() => {
    if (!session) return;
    let active = true;
    let timer: number;
    const renew = async () => {
      const token = await refreshPlaybackToken();
      if (active && !token) timer = window.setTimeout(renew, 5000);
    };
    timer = window.setTimeout(renew, (session.refreshAfterSeconds || 240) * 1000);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [session, refreshPlaybackToken]);

  // Move the watermark and report playback progress.
  useEffect(() => {
    if (!session) return;

    const wmTimer = window.setInterval(() => {
      const top = 12 + Math.floor(Math.random() * 64);
      const right = 8 + Math.floor(Math.random() * 64);
      setWmPos({ top: `${top}%`, right: `${right}%` });
    }, 14000);


    const progressTimer = window.setInterval(() => {
      if (videoRef.current && !videoRef.current.paused) {
        const now = Date.now();
        const deltaSec = Math.min(15, Math.max(1, Math.round((now - lastTickEpochRef.current) / 1000)));
        watchAccumulatedRef.current += deltaSec;
        lastTickEpochRef.current = now;
        void syncProgress(false);
        void syncAnalyticsHeartbeat(false);
      }
    }, 10000);

    return () => {
      window.clearInterval(wmTimer);

      window.clearInterval(progressTimer);
    };
  }, [session, refreshPlaybackToken, syncProgress, syncAnalyticsHeartbeat]);

  // External timestamp deep-link seek
  useEffect(() => {
    if (seekToSeconds === null || seekToSeconds === undefined || seekToSeconds < 0) {
      return;
    }
    const vid = videoRef.current;
    if (!vid) return;

    const applySeek = () => {
      const bounded =
        vid.duration && !Number.isNaN(vid.duration)
          ? Math.min(seekToSeconds, Math.max(0, Math.floor(vid.duration - 1)))
          : seekToSeconds;
      vid.currentTime = bounded;
      savedPositionRef.current = bounded;
      setCurrentTime(bounded);
      setShowResumeBanner(false);
      void vid.play().catch(() => {});
    };

    if (vid.readyState >= 1) {
      applySeek();
    } else {
      vid.addEventListener('loadedmetadata', applySeek, { once: true });
      return () => vid.removeEventListener('loadedmetadata', applySeek);
    }
  }, [seekToSeconds, seekTriggerKey, loading]);

  // Synchronize HTML5 <track> element mode with activeCaptionId
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || !vid.textTracks) return;
    for (let i = 0; i < vid.textTracks.length; i += 1) {
      const track = vid.textTracks[i];
      if (!track) continue;
      const matchingCaption = captions[i];
      if (matchingCaption && matchingCaption.id === activeCaptionId) {
        track.mode = 'showing';
      } else {
        track.mode = 'disabled';
      }
    }
  }, [activeCaptionId, captions, loading]);

  const seek = (seconds: number) => {
    const video = videoRef.current;
    if (!video || !Number.isFinite(video.duration) || video.readyState === 0) return;
    const next = Math.max(0, Math.min(seconds, video.duration));
    video.currentTime = next;
    savedPositionRef.current = next;
    setCurrentTime(Math.floor(next));
    setShowResumeBanner(false);
  };

  const seekBy = (delta: number) => seek((videoRef.current?.currentTime ?? 0) + delta);

  const togglePlay = () => {
    const vid = videoRef.current;
    if (!vid) return;
    if (vid.paused) {
      setShowResumeBanner(false);
      lastTickEpochRef.current = Date.now();
      void vid.play().catch(() => setIsPlaying(false));
    } else {
      vid.pause();
    }
  };

  const toggleMute = () => {
    const vid = videoRef.current;
    if (!vid) return;
    vid.muted = !vid.muted;
    setIsMuted(vid.muted);
  };

  const handleQualityChange = (levelIndex: number) => {
    savePlayerSetting('bosla_player_height', String(levels.find(level => level.index === levelIndex)?.height ?? 0));
    setSelectedLevel(levelIndex);
    if (hlsRef.current) {
      hlsRef.current.currentLevel = levelIndex;
    }
  };

  const handleSpeedChange = async (rate: number) => {
    setPlaybackRate(rate);
    if (videoRef.current) {
      videoRef.current.playbackRate = rate;
    }
    if (typeof window !== 'undefined') {
      savePlayerSetting('bosla_player_speed', String(rate));
    }
    if (user) {
      try {
        await apiFetch('/learning/preferences/playback', {
          method: 'PATCH',
          body: JSON.stringify({ preferredPlaybackRate: rate }),
        });
      } catch {
        // Keep speed applied locally if offline
      }
    }
  };

  const handleCaptionChange = (captionId: string | 'off', langCode?: string) => {
    setActiveCaptionId(captionId);
    if (typeof window !== 'undefined') {
      savePlayerSetting('bosla_player_caption_lang', langCode || 'off');
    }
  };

  const handleRestartFromBeginning = () => {
    const vid = videoRef.current;
    if (!vid) return;
    vid.currentTime = 0;
    savedPositionRef.current = 0;
    setCurrentTime(0);
    setShowResumeBanner(false);
    void syncProgress(false, 0, true);
    void vid.play().catch(() => {});
  };

  const [aspect, setAspect] = useState(16 / 9);
  const [expanded, setExpanded] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const updateAspect = (event: React.SyntheticEvent<HTMLVideoElement>) => {
    const { videoWidth, videoHeight } = event.currentTarget;
    if (videoWidth && videoHeight) setAspect(videoWidth / videoHeight);
  };

  useEffect(() => {
    const el = containerRef.current;
    const sync = () => setFullscreen(document.fullscreenElement === el);
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);

  // Keep the same video element, controls and watermark when native fullscreen is unavailable.
  useEffect(() => {
    const el = containerRef.current;
    if (!expanded || !el) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setExpanded(false);
    };
    document.addEventListener('keydown', close);
    if (typeof el.showPopover === 'function') {
      el.setAttribute('popover', 'manual');
      try {
        el.showPopover();
      } catch {
        el.removeAttribute('popover');
      }
    }
    return () => {
      el.removeAttribute('popover');
      document.body.style.overflow = previous;
      document.removeEventListener('keydown', close);
    };
  }, [expanded]);

  const toggleFullscreen = async () => {
    const el = containerRef.current;
    if (!el) return;
    if (expanded) return setExpanded(false);
    if (document.fullscreenElement === el) {
      await document.exitFullscreen().catch(() => {});
      return;
    }
    if (document.fullscreenEnabled && el.requestFullscreen) {
      try {
        await el.requestFullscreen();
        return;
      } catch {
        // Some mobile browsers only support native fullscreen for the video itself.
      }
    }
    setExpanded(true);
  };

  const formatTime = (secs: number) => {
    const s = Math.max(0, Math.floor(secs));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${formatNumber(m)}:${r < 10 ? formatNumber(0) : ''}${formatNumber(r)}`;
  };

  const [showText, setShowText] = useState(false);
  const [searchCaption, setSearchCaption] = useState('');
  const [lines, setLines] = useState<Array<{ start: number; text: string }>>([]);
  const [textUnavailable, setTextUnavailable] = useState(false);
  useEffect(() => {
    if (!showText) return;
    setLines([]);
    setTextUnavailable(false);
    const index = Math.max(0, captions.findIndex(c => c.id === activeCaptionId));
    const track = videoRef.current?.querySelectorAll('track')[index];
    if (!track) return;
    const read = () => {
      const cues = Array.from(track.track.cues ?? []);
      const rows = cues.map(cue => ({
        start: cue.startTime,
        text: (cue as VTTCue).getCueAsHTML?.().textContent ?? (cue as VTTCue).text ?? '',
      }));
      setLines(rows);
      setTextUnavailable(!rows.length);
    };
    const fail = () => setTextUnavailable(true);
    track.addEventListener('load', read);
    track.addEventListener('error', fail);
    if (track.track.mode === 'disabled') track.track.mode = 'hidden';
    if (track.readyState === 2) read();
    if (track.readyState === 3) fail();
    return () => {
      track.removeEventListener('load', read);
      track.removeEventListener('error', fail);
      if (track.track.mode === 'hidden') track.track.mode = 'disabled';
    };
  }, [captions, activeCaptionId, showText, loading]);

  const autoQualityLabel = activeAutoHeight
    ? `${t('player.qualityAuto')} (${formatNumber(activeAutoHeight)}p)`
    : t('player.qualityAuto');

  const isProcessingStage =
    readiness &&
    !readiness.readyForPlayback &&
    isPreparing(readiness.status);

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      role="group"
      aria-label={isEn ? 'Video player' : 'مشغل الفيديو'}
      onKeyDown={(event) => {
        if (event.altKey || event.ctrlKey || event.metaKey || loading || error || isProcessingStage) return;
        if ((event.target as HTMLElement).closest('input, select, textarea, [contenteditable]')) return;
        switch (event.key.toLowerCase()) {
          case 'arrowleft': seekBy(-10); break;
          case 'arrowright': seekBy(10); break;
          case ' ':
            if (event.target !== event.currentTarget) return;
            togglePlay();
            break;
          case 'k': togglePlay(); break;
          case 'm': toggleMute(); break;
          case 'f': void toggleFullscreen(); break;
          default: return;
        }
        event.preventDefault();
      }}
      onPointerMove={revealControls}
      onPointerDown={revealControls}
      onFocus={revealControls}
      data-idle={isPlaying && idle && !loading && !error}
      data-expanded={expanded}
      onContextMenu={(e) => e.preventDefault()}
      className={`${styles.player} bosla-preserve-dark relative overflow-hidden sm:rounded-2xl select-none`}
    >
      <div className={styles.stage} style={{ aspectRatio: aspect }}>
        <video
          ref={videoRef}
          onLoadedMetadata={event => {
            updateAspect(event);
            event.currentTarget.playbackRate = playbackRate;
          }}
          onResize={updateAspect}
          onPointerDown={event => {
            touch.current = event.pointerType === 'touch';
            gesture.current = touch.current && event.isPrimary ? {x:event.clientX,y:event.clientY,start:event.currentTarget.currentTime} : undefined;
          }}
          onPointerCancel={()=>{gesture.current=undefined}}
          onPointerUp={event=>{
            const start=gesture.current;
            gesture.current=undefined;
            if(!start)return;
            const dx=event.clientX-start.x;
            if(Math.abs(dx)<35 || Math.abs(dx)<Math.abs(event.clientY-start.y)*1.5)return;
            ignoreTapUntil.current=performance.now()+350;
            window.clearTimeout(tapTimer.current);
            tapSide.current=0;
            seek(start.start+Math.round(60*dx/Math.max(1,event.currentTarget.clientWidth)));
          }}
          onClick={handleVideoTap}
          style={{ touchAction: 'pan-y pinch-zoom' }}
          muted={isMuted}
          autoPlay={startPlaying}
          onVolumeChange={(event) => setIsMuted(event.currentTarget.muted)}
          preload={startPlaying ? 'auto' : 'metadata'}
          poster={posterUrl || undefined}
          className="h-full w-full object-contain"
          playsInline
          controlsList="nodownload noplaybackrate"
          disablePictureInPicture
          crossOrigin="use-credentials"
          onCanPlay={(event) => {
            setLoading(false);
            setRecoveringMessage(null);
            if (!startPlaying || attemptedStart.current) return;
            attemptedStart.current = true;
            void event.currentTarget.play().catch(() => setIsPlaying(false));
          }}
          onPlaying={() => { setLoading(false); setRecoveringMessage(null); }}
          onError={() => {
            if (hlsRef.current || !videoRef.current?.error) return;
            setLoading(false);
            setError(isEn ? 'Unable to load this video. Please retry.' : 'تعذر تحميل الفيديو. حاول مرة أخرى.');
          }}
          onPlay={() => {
            revealControls();
            setUpNext(null);
            lastTickEpochRef.current = Date.now();
            setIsPlaying(true);
            setRecoveringMessage(null);
          }}
          onWaiting={() => {
            rebufferCountRef.current += 1;
          }}
          onPause={() => {
            setIsPlaying(false);
            void syncProgress(false);
            void syncAnalyticsHeartbeat(false);
          }}
          onTimeUpdate={() => {
            const vid = videoRef.current;
            if (!vid) return;
            if(repeat?.b && vid.currentTime>=repeat.b){seek(repeat.a);return}
            const nowSec = Math.floor(vid.currentTime);
            const durSec =
              vid.duration && !Number.isNaN(vid.duration)
                ? Math.floor(vid.duration)
                : totalDuration;
            const slot=Math.floor(nowSec/frameInterval);
            if(!vid.seeking && vid.readyState>=2 && vid.videoWidth>0 && slot>=0 && slot<72 &&
               !frames.current.has(slot) && matchMedia('(hover:hover)').matches){
              const small=document.createElement('canvas');
              small.width=112;
              small.height=63;
              const ctx=small.getContext('2d');
              if(ctx){
                const scale=Math.min(112/vid.videoWidth,63/vid.videoHeight);
                const width=vid.videoWidth*scale, height=vid.videoHeight*scale;
                try{
                  ctx.drawImage(vid,(112-width)/2,(63-height)/2,width,height);
                  ctx.fillStyle='rgba(0,0,0,0.65)';
                  ctx.fillRect(0,49,112,14);
                  ctx.fillStyle='white';
                  ctx.font='9px system-ui';
                  ctx.fillText(session?.watermark?.text||session?.watermark?.fullName||'BOSLA',3,59,106);
                  frames.current.set(slot,small);
                }catch{/* use the lesson cover when frame drawing is unavailable */}
              }
            }
            setCurrentTime(nowSec);
            savedPositionRef.current = nowSec;
            if (vid.duration && !Number.isNaN(vid.duration)) {
              setTotalDuration(durSec);
            }
            onTimeChange?.(nowSec, durSec);
            if (!catalogPreview && user && playbackMode !== 'intro' && nowSec > 0 && nowSec % 5 === 0 && nowSec !== lastSavedPositionRef.current) {
              lastSavedPositionRef.current = nowSec;
              void syncProgress(false, nowSec);
            }
          }}
          onEnded={() => {
            setIsPlaying(false);
            setShowResumeBanner(false);
            if (playbackMode === 'intro') {
              void syncAnalyticsHeartbeat(true);
              onIntroEnded?.();
              return;
            }
            void syncProgress(true);
            void syncAnalyticsHeartbeat(true);
            if (nextVideo) {
              setRemaining(5);
              setUpNext(nextVideo.id);
            }
          }}
        >
          {captions.map((track) => {
            const rawVtt = track.url || track.vttEndpointUrl || '';
            const trackSrc =
              rawVtt.startsWith('/api/') || /^https?:\/\//i.test(rawVtt)
                ? rawVtt
                : `${API_BASE_URL}${rawVtt}`;
            return (
              <track
                key={track.id}
                kind="subtitles"
                src={trackSrc}
                srcLang={track.languageCode || track.language || 'ar'}
                label={pick(track, 'label').text || track.labelAr}
                default={track.id === activeCaptionId}
              />
            );
          })}
        </video>
        {nextVideo && upNext === nextVideo.id && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-slate-950/90 p-3 text-center text-white">
            <strong className="line-clamp-2 text-sm">{isEn ? 'Up next' : 'الدرس التالي'} · {nextVideo.title}</strong>
            <div className="flex gap-3">
              <button type="button" className="min-h-11 rounded-lg bg-white px-4 font-bold text-slate-950"
                onClick={() => { setUpNext(null); nextVideo.play(); }}>
                {isEn ? 'Play now' : 'شغّل الآن'} ({remaining})
              </button>
              <button type="button" className="min-h-11 rounded-lg border border-white px-4" onClick={() => setUpNext(null)}>
                {isEn ? 'Cancel' : 'إلغاء'}
              </button>
            </div>
          </div>
        )}
        {(!nextVideo || upNext !== nextVideo.id) && !loading && !recoveringMessage && !error && !isProcessingStage && !isPlaying && !showResumeBanner && (
          <button type="button" onClick={togglePlay}
            aria-label={isEn ? 'Play video' : 'تشغيل الفيديو'}
            className="absolute inset-0 grid w-full cursor-pointer place-items-center bg-black/15 hover:bg-black/25">
            <span className="grid h-14 w-14 place-items-center rounded-full border border-white/60 bg-slate-950/80 text-white shadow-lg">
              <Play aria-hidden="true" className="h-6 w-6 fill-current" />
            </span>
          </button>
        )}

        {/* Stage 1: Video Uploaded / Transcoding in progress (Prevent premature playback) */}
        {isProcessingStage && (
          <div
            data-testid="player-processing-stage"
            className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-3 bg-slate-950/95 px-6 text-center"
          >
            <Loader2 className="h-9 w-9 animate-spin text-[#8CA2FF]" />
            <div className="space-y-1 max-w-md">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/30 bg-amber-500/15 px-3 py-1 text-xs font-extrabold text-amber-300">
                {isEn
                  ? 'Upload complete — preparing playback'
                  : 'اكتمل الرفع — جارٍ التجهيز للتشغيل'}
              </span>
              <h3 className="text-base font-extrabold text-white pt-1">
                {pick(readiness, 'stageLabel').text ||
                  (isEn
                    ? 'Upload complete — encoding adaptive bitrates...'
                    : 'اكتمل الرفع وجارٍ تجهيز الجودات التكيفية...')}
              </h3>
              <p className="text-xs text-slate-300 leading-relaxed">
                {isEn
                  ? 'The video is being transcoded into adaptive multi-bitrate HLS and duration is being extracted automatically. Playback begins as soon as processing finishes.'
                  : 'يتم الآن تحويل الفيديو إلى بث تكيفي متعدد الجودات (HLS) واستخراج مدة الدرس تلقائياً. سيبدأ التشغيل فور جاهزية المصدر.'}
              </p>
            </div>
          </div>
        )}

        {/* Loading / Auto-Recovering Overlay */}
        {(loading || recoveringMessage) && !isProcessingStage && !error && (
          <div className="absolute inset-0 z-25 flex flex-col items-center justify-center gap-2 bg-slate-950/80 px-4 text-center">
            <Loader2 className="h-7 w-7 animate-spin text-[#8CA2FF]" />
            <span className="text-sm font-semibold text-slate-200">
              {recoveringMessage ||
                (isEn ? 'Initializing secure stream...' : 'جاري تهيئة البث الآمن...')}
            </span>
          </div>
        )}

        {/* Structured In-Player Error & Recovery Overlay (keeps <video> mounted and preserves currentTime) */}
        {error && (
          <div
            data-testid="player-error-overlay"
            className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-4 bg-slate-950/92 px-6 text-center"
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-rose-500/30 bg-rose-500/15 text-rose-300">
              <AlertTriangle className="h-6 w-6" />
            </div>
            <div className="max-w-md space-y-1.5">
              <h3 className="text-base font-extrabold text-white">
                {isEn
                  ? 'Adaptive playback is currently unavailable'
                  : 'تعذر تشغيل البث التكيفي حالياً'}
              </h3>
              <p className="text-xs text-slate-300 leading-relaxed">{error}</p>
              {savedPositionRef.current > 0 && (
                <p className="text-[11px] font-semibold text-[#8CA2FF] tabular-nums">
                  {isEn
                    ? `Playback position saved at ${formatTime(savedPositionRef.current)}`
                    : `تم حفظ موضع المشاهدة عند الدقيقة ${formatTime(savedPositionRef.current)}`}
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <Button
                type="button"
                variant="primary"
                size="sm"
                data-testid="player-retry-btn"
                onClick={() => void handleManualRetry()}
              >
                <RefreshCw className="h-4 w-4" />
                {isEn ? 'Retry Playback' : 'إعادة محاولة التشغيل'}
              </Button>
              {canRetranscode && resolvedVideoAssetId && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  data-testid="player-retranscode-btn"
                  disabled={retranscoding}
                  onClick={() => void handleRetranscode()}
                >
                  <Wrench className="h-4 w-4" />
                  {retranscoding
                    ? isEn
                      ? 'Re-processing...'
                      : 'جارٍ إعادة التجهيز...'
                    : isEn
                      ? 'Re-process Video'
                      : 'إعادة تجهيز الفيديو'}
                </Button>
              )}
            </div>
          </div>
        )}

        {/* Resume Watching Prompt Banner */}
        {!loading && !error && !isProcessingStage && showResumeBanner && initialWatchedSeconds >= 10 && (
          <div
            data-testid="resume-watching-banner"
            className="absolute top-3 right-3 left-3 z-20 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#8CA2FF]/35 bg-[#070D2B]/90 px-3.5 py-2 text-xs backdrop-blur-md"
          >
            <span className="font-semibold text-[#EEF0FF] tabular-nums">
              {isEn
                ? `Resuming lesson from ${formatTime(initialWatchedSeconds)}`
                : `تم استئناف الدرس من الدقيقة ${formatTime(initialWatchedSeconds)}`}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                data-testid="resume-continue-btn"
                onClick={() => {
                  setShowResumeBanner(false);
                  void videoRef.current?.play().catch(() => {});
                }}
                className="rounded-lg bg-[#27389A] px-2.5 py-1 font-extrabold text-white hover:bg-[#3145B8]"
              >
                {isEn ? 'Resume from where you stopped' : 'متابعة من حيث توقفت'}
              </button>
              <button
                type="button"
                data-testid="resume-restart-btn"
                onClick={handleRestartFromBeginning}
                className="inline-flex items-center gap-1 rounded-lg border border-white/20 bg-white/10 px-2.5 py-1 font-bold text-slate-200 hover:bg-white/20"
              >
                <RotateCcw className="h-3 w-3" />
                {isEn ? 'Start from beginning' : 'البدء من البداية'}
              </button>
            </div>
          </div>
        )}

        {/* Dynamic Anti-Screen-Recording Watermark Overlay */}
        {session?.watermark?.enabled !== false &&
          (session?.watermark?.text || session?.watermark?.fullName) &&
          !error &&
          !isProcessingStage && (
            <div
              data-testid="bosla-video-watermark"
              aria-hidden="true"
              style={{
                top: wmPos.top,
                right: wmPos.right,
                opacity: session.watermark.opacity ?? 0.28,
              }}
              className="pointer-events-none absolute z-10 rounded-lg bg-slate-950/45 px-2.5 py-1 font-mono text-[11px] font-semibold text-white/85 backdrop-blur-[1px] transition-all duration-700"
            >
              {session.watermark.text ? (
                <span>{session.watermark.text}</span>
              ) : (
                <>
                  <span>{session.watermark.fullName}</span>
                  <span className="mx-1.5">•</span>
                  <span dir="ltr">#{session.watermark.sessionShortId}</span>
                </>
              )}
            </div>
          )}
      </div>

      {offline && (
        <p role="status" className="bg-slate-900 px-3 py-2 text-center text-sm text-white">
          {isEn ? 'Offline. Playback will retry when you reconnect.' : 'الاتصال انقطع. هنحاول نكمّل الفيديو لما الإنترنت يرجع.'}
        </p>
      )}
      {/* Custom Accessible Control Bar */}
      <div className={styles.controls} dir="ltr">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={togglePlay}
            disabled={Boolean(isProcessingStage || loading || error)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-900 text-white hover:bg-indigo-800 disabled:opacity-40"
            aria-label={
              isPlaying
                ? isEn
                  ? 'Pause'
                  : 'إيقاف مؤقت'
                : isEn
                  ? 'Play'
                  : 'تشغيل'
            }
          >
            {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          </button>

          {([-10, 10] as const).map((delta) => {
            const Icon = delta < 0 ? RotateCcw : RotateCw;
            const label = delta < 0
              ? (isEn ? 'Back 10 seconds' : 'ترجيع 10 ثوانٍ')
              : (isEn ? 'Forward 10 seconds' : 'تقديم 10 ثوانٍ');
            return (
              <button key={delta} type="button" title={label} aria-label={label}
                disabled={Boolean(isProcessingStage || loading || error)}
                onClick={() => seekBy(delta)}
                className="relative grid place-items-center rounded-lg text-white hover:bg-slate-700 disabled:opacity-40">
                <Icon size={25} strokeWidth={1.6} />
                <span className="absolute pt-0.5 text-[10px] font-bold">10</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={toggleMute}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-slate-800 text-slate-200 hover:bg-slate-700"
            aria-label={
              isMuted
                ? isEn
                  ? 'Unmute'
                  : 'إلغاء كتم الصوت'
                : isEn
                  ? 'Mute'
                  : 'كتم الصوت'
            }
          >
            {isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
        </div>

        <div className={styles.timeline} dir="ltr">
          <span>{formatTime(currentTime)}</span>
          <div className="relative flex min-h-8 flex-1 items-center"
            onPointerLeave={()=>setHover(undefined)}
            onPointerMove={event=>{
              if(event.pointerType!=='mouse')return;
              const box=event.currentTarget.getBoundingClientRect();
              setHover(Math.floor(totalDuration*Math.max(0,Math.min(1,(event.clientX-box.left)/box.width))));
            }}>
          {hover!==undefined && totalDuration>0 && <div className="pointer-events-none absolute bottom-full z-30 w-28 -translate-x-1/2 rounded-lg bg-slate-950 p-1 text-center text-xs text-white"
            style={{left:'clamp(25px,'+(100*hover/totalDuration)+'%,calc(100% - 25px))'}}>
            {previewFrame?<canvas ref={thumb} width={112} height={63} className="w-full rounded" />:
              posterUrl && <img src={posterUrl} alt="" className="aspect-video w-full rounded object-cover"/>}
            <bdi className="line-clamp-2">{chapters.filter(ch=>ch.at<=hover).at(-1)?.title}</bdi>{formatTime(hover)}
          </div>}
          {totalDuration>0 && markers.filter(m=>m.at<=totalDuration).map((m,i)=><button key={i} type="button"
            style={{left:100*m.at/totalDuration+'%',width:14,height:16,top:-2,transform:'translateX(-50%)'}}
            className="absolute z-10 text-amber-300" onClick={()=>seek(m.at)} title={m.text||formatTime(m.at)}
            aria-label={formatTime(m.at)+' '+m.text}>▾</button>)}
          <input
            type="range"
            min={0}
            max={Math.max(totalDuration, 1)}
            value={Math.min(currentTime, Math.max(totalDuration, 1))}
            onChange={(event) => seek(Number(event.target.value))}
            aria-label={isEn ? 'Video progress' : 'شريط تقدم الفيديو'}
            className="h-1.5 w-full cursor-pointer accent-amber-500"
          />
          </div>
          <span>{formatTime(totalDuration)}</span>
        </div>

        <div className={styles.settings} dir={isEn ? "ltr" : "rtl"}>
          {/* Subtitles / Captions Selector */}
          {captions.length > 0 && (
            <label className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-2 py-1 text-slate-200">
              <Captions className="h-3.5 w-3.5 text-[#8CA2FF]" aria-hidden="true" />
              <select
                aria-label={isEn ? 'Subtitles & Captions' : 'الترجمة والنصوص'}
                data-testid="player-subtitle-select"
                value={activeCaptionId}
                onChange={(e) => {
                  const val = e.target.value;
                  const chosen = captions.find((c) => c.id === val);
                  handleCaptionChange(val, chosen?.languageCode || chosen?.language || 'off');
                }}
                className="bg-transparent text-xs font-bold text-slate-100 focus:outline-none cursor-pointer"
              >
                <option value="off" className="bg-slate-900 text-slate-200">
                  {t('player.captionsOff')}
                </option>
                {captions.map((c) => (
                  <option key={c.id} value={c.id} className="bg-slate-900 text-slate-100">
                    {pick(c, 'label').text || c.labelAr}
                  </option>
                ))}
              </select>
            </label>
          )}

          {/* Persistent Playback Speed Selector */}
          <label className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-2 py-1 text-slate-200">
            <Gauge className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
            <select
              aria-label={t('player.playbackSpeed')}
              data-testid="player-speed-select"
              dir="ltr"
              value={String(playbackRate)}
              onChange={(e) => void handleSpeedChange(Number(e.target.value))}
              className="bg-transparent text-xs font-bold text-slate-100 focus:outline-none cursor-pointer tabular-nums"
            >
              {SPEED_OPTIONS.map((rate) => (
                <option key={rate} value={String(rate)} className="bg-slate-900 text-slate-100">
                  {rate}x
                </option>
              ))}
            </select>
          </label>

          {/* Quality Selector */}
          <label className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-2 py-1 text-slate-200">
            <Settings className="h-3.5 w-3.5 text-[#8CA2FF]" aria-hidden="true" />
            <select
              aria-label={isEn ? 'Video quality' : 'جودة الفيديو'}
              data-testid="player-quality-select"
              dir="ltr"
              value={String(selectedLevel)}
              onChange={(e) => handleQualityChange(Number(e.target.value))}
              className="bg-transparent text-xs font-bold text-slate-100 focus:outline-none cursor-pointer tabular-nums"
            >
              <option value="-1" className="bg-slate-900 text-slate-100">
                {autoQualityLabel}
              </option>
              {levels.map((lvl) => (
                <option key={lvl.index} value={String(lvl.index)} className="bg-slate-900 text-slate-100">
                  {lvl.height}p
                </option>
              ))}
            </select>
          </label>
        </div>
          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-slate-800 text-slate-200 hover:bg-slate-700"
            aria-pressed={expanded || fullscreen}
            aria-label={expanded || fullscreen ? (isEn ? 'Exit fullscreen' : 'الخروج من ملء الشاشة') : (isEn ? 'Fullscreen' : 'ملء الشاشة')}
          >
            {expanded || fullscreen ? <Minimize className="h-5 w-5" /> : <Maximize className="h-5 w-5" />}
          </button>
      </div>

      {!catalogPreview && playbackMode==='lesson' && !loading && !error && !isProcessingStage && <div className="flex flex-wrap items-center gap-1 bg-[#0c1531] px-3 text-xs text-slate-100">
        {!fullscreen && <button className="min-h-10 px-2 hover:underline" type="button" aria-pressed={expanded}
          onClick={()=>setExpanded(!expanded)}>{expanded?(isEn?'Exit focus':'إنهاء التركيز'):(isEn?'Focus mode':'وضع التركيز')}</button>}
        <button className="min-h-10 px-2 hover:underline" type="button"
          onClick={()=>setRepeat(!repeat?{a:currentTime}:repeat.b?undefined:currentTime>repeat.a?{a:repeat.a,b:currentTime}:undefined)}>
          {!repeat?(isEn?'Start loop A':'بداية التكرار A'):repeat.b?(isEn?'Stop loop':'إيقاف التكرار'):(isEn?'End loop B':'نهاية التكرار B')}
          {repeat && <bdi dir="ltr"> {formatTime(repeat.a)} {repeat.b && '– '+formatTime(repeat.b)}</bdi>}
        </button>
        {repeat && !repeat.b && <button type="button" className="min-h-10 px-2" onClick={()=>setRepeat(undefined)}>{isEn?'Cancel':'إلغاء'}</button>}
        {!!introEnd && currentTime<introEnd && introEnd<totalDuration && <button type="button" className="ms-auto min-h-10 font-bold" onClick={()=>seek(introEnd)}>{isEn?'Skip intro':'تخطي المقدمة'}</button>}
      </div>}
      {captions.length > 0 && !expanded && !fullscreen && playbackMode === 'lesson' && (
        <div className="bg-slate-900 px-3 text-sm text-white">
          <button type="button" className="min-h-11 font-bold" aria-expanded={showText} onClick={() => setShowText(!showText)}>
            {isEn ? 'Search transcript' : 'بحث في نص الفيديو'}
          </button>
          {showText && (
            <div className="space-y-2 pb-3">
              <input type="search" value={searchCaption} onChange={e => setSearchCaption(e.target.value)}
                className="min-h-11 w-full rounded-lg border border-slate-500 bg-slate-800 px-3 text-white"
                aria-label={isEn ? 'Search captions' : 'ابحث في الترجمة'} placeholder={isEn ? 'Search captions' : 'ابحث في الترجمة'} />
              <div className="max-h-52 overflow-y-auto">
                {textUnavailable ? (isEn ? 'Transcript unavailable' : 'النص غير متاح') :
                  !lines.length ? (isEn ? 'Loading…' : 'جاري التحميل…') :
                  !lines.some(line => line.text.toLowerCase().includes(searchCaption.trim().toLowerCase())) ?
                    (isEn ? 'No matches' : 'لا توجد نتائج') : null}
                {lines.filter(line => line.text.toLowerCase().includes(searchCaption.trim().toLowerCase())).map(line => (
                  <button key={line.start + line.text} type="button" onClick={() => seek(line.start)}
                    className="flex min-h-11 w-full items-center gap-3 border-t border-slate-700 py-2 text-start hover:bg-slate-800">
                    <bdi dir="ltr" className="text-indigo-200">{formatTime(Math.floor(line.start))}</bdi>
                    <span dir="auto">{line.text}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
      {!catalogPreview && captions.length === 0 && !isProcessingStage && !error && (
        <div
          data-testid="player-captions-notice"
          className="flex items-center gap-2 border-t border-slate-800/80 bg-slate-950/90 px-4 py-1.5 text-[11px] text-slate-300"
        >
          <Captions className="h-3.5 w-3.5 text-[#8CA2FF] shrink-0" aria-hidden="true" />
          <span>{t('player.subtitlesNotice')}</span>
        </div>
      )}
    </div>
  );
}
