'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, CameraOff, Mic, MicOff } from 'lucide-react';
import { Room, RoomEvent, Track } from 'livekit-client';
import { apiFetch } from '@/lib/api';
import { Button, AlertBanner } from '@/components/ui/primitives';
import { useI18n } from '@/i18n/I18nProvider';

type Access = { url: string; token: string; isHost: boolean; title: string; endsAt: string };

export function TrainingRoom({ sessionId }: { sessionId: string }) {
  const { isEn, formatApiError } = useI18n();
  const roomRef = useRef<Room | null>(null);
  const mediaRef = useRef<HTMLDivElement>(null);
  const [access, setAccess] = useState<Access>();
  const [busy, setBusy] = useState(false);
  const [deviceBusy, setDeviceBusy] = useState(false);
  const [connected, setConnected] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [ended, setEnded] = useState(false);
  const [camera, setCamera] = useState(false);
  const [microphone, setMicrophone] = useState(false);
  const [error, setError] = useState<string>();
  const [audioBlocked, setAudioBlocked] = useState(false);
  const active = useRef(true);

  const disconnect = useCallback(() => {
    const room = roomRef.current;
    roomRef.current = null;
    if (room) void room.disconnect().catch(() => {});
    mediaRef.current?.replaceChildren();
    setConnected(false);
    setReconnecting(false);
    setCamera(false);
    setMicrophone(false);
    setAudioBlocked(false);
  }, []);

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      const room = roomRef.current;
      roomRef.current = null;
      if (room) void room.disconnect().catch(() => {});
    };
  }, []);

  useEffect(() => {
    if (!connected || !access) return;
    let timer: number;
    const checkEnd = () => {
      const remaining = Date.parse(access.endsAt) - Date.now();
      if (remaining <= 0) {
        setEnded(true);
        disconnect();
      } else {
        timer = window.setTimeout(checkEnd, Math.min(remaining, 2_147_483_647));
      }
    };
    checkEnd();
    return () => window.clearTimeout(timer);
  }, [access, connected, disconnect]);

  function attach(track: Track, local = false) {
    if (local && track.kind === Track.Kind.Audio) return;
    const element = track.attach();
    if (element instanceof HTMLVideoElement) {
      element.playsInline = true;
      element.muted = local;
      element.className = 'absolute inset-0 h-full w-full object-contain';
    }
    element.hidden = track.isMuted;
    mediaRef.current?.append(element);
  }

  async function connect() {
    setBusy(true);
    setError(undefined);
    const room = new Room({ adaptiveStream: true, dynacast: true });
    let joined = false;
    roomRef.current = room;
    try {
      const grant = await apiFetch<Access>('/lms/sessions/' + encodeURIComponent(sessionId) + '/live-access', { method: 'POST' });
      if (roomRef.current !== room) return;
      setAccess(grant);
      room
        .on(RoomEvent.TrackSubscribed, (track) => attach(track))
        .on(RoomEvent.TrackMuted, (publication) => {
          publication.track?.attachedElements.forEach((element) => { element.hidden = true; });
        })
        .on(RoomEvent.TrackUnmuted, (publication) => {
          publication.track?.attachedElements.forEach((element) => { element.hidden = false; });
        })
        .on(RoomEvent.TrackUnsubscribed, (track) => track.detach().forEach((element) => element.remove()))
        .on(RoomEvent.LocalTrackPublished, (publication) => { if (publication.track) attach(publication.track, true); })
        .on(RoomEvent.LocalTrackUnpublished, (publication) => publication.track?.detach().forEach((element) => element.remove()))
        .on(RoomEvent.AudioPlaybackStatusChanged, () => setAudioBlocked(!room.canPlaybackAudio))
        .on(RoomEvent.Reconnecting, () => setReconnecting(true))
        .on(RoomEvent.Reconnected, () => setReconnecting(false))
        .on(RoomEvent.Disconnected, () => {
          if (joined && roomRef.current === room) {
            disconnect();
            setError(isEn ? 'Connection lost. Rejoin to continue.' : 'الاتصال اتقطع. ادخل الغرفة مرة تانية علشان تكمل.');
          }
        });
      await room.connect(grant.url, grant.token);
      if (roomRef.current !== room) { await room.disconnect(); return; }
      joined = true;
      setConnected(true);
      setAudioBlocked(!room.canPlaybackAudio);
    } catch (err: any) {
      if (roomRef.current !== room) return;
      disconnect();
      setError(formatApiError(err?.code, err?.message) || (isEn ? 'Could not join the live room.' : 'تعذر دخول غرفة البث.'));
    } finally {
      if (active.current) setBusy(false);
    }
  }

  async function toggleDevice(kind: 'camera' | 'microphone') {
    const room = roomRef.current;
    if (!room || !access?.isHost || deviceBusy) return;
    setDeviceBusy(true);
    setError(undefined);
    try {
      if (kind === 'camera') {
        await room.localParticipant.setCameraEnabled(!camera);
        if (roomRef.current === room) setCamera(room.localParticipant.isCameraEnabled);
      } else {
        await room.localParticipant.setMicrophoneEnabled(!microphone);
        if (roomRef.current === room) setMicrophone(room.localParticipant.isMicrophoneEnabled);
      }
    } catch {
      setError(isEn ? 'Check browser permissions and make sure the device is available.' : 'راجع إذن الكاميرا والمايك وتأكد إن الجهاز متاح.');
    } finally { setDeviceBusy(false); }
  }

  return (
    <section className="mx-auto max-w-5xl space-y-5 px-4 py-10">
      <h1 className="text-3xl font-extrabold">{access?.title || (isEn ? 'Live training room' : 'غرفة التدريب المباشر')}</h1>
      {error && <AlertBanner tone="danger">{error}</AlertBanner>}
      {ended && <AlertBanner tone="info">{isEn ? 'The session has ended.' : 'الجلسة انتهت.'}</AlertBanner>}
      {reconnecting && <p role="status">{isEn ? 'Reconnecting…' : 'جاري إعادة الاتصال…'}</p>}
      <div className="relative aspect-video overflow-hidden rounded-xl bg-slate-950 text-white">
        <p className="absolute inset-0 grid place-items-center px-6 text-center text-sm">
          {connected ? (isEn ? 'Waiting for the camera to start' : 'في انتظار تشغيل الكاميرا') : (isEn ? 'Join to view the broadcast' : 'ادخل الغرفة لمتابعة البث')}
        </p>
        <div ref={mediaRef} className="absolute inset-0" />
      </div>
      <div className="flex flex-wrap gap-3">
        {!connected && !ended && <Button type="button" onClick={connect} disabled={busy}>
          {busy ? (isEn ? 'Connecting…' : 'جاري الاتصال…') : (isEn ? 'Join live room' : 'دخول غرفة البث')}
        </Button>}
        {connected && access?.isHost && <>
          <Button type="button" variant="outline" disabled={deviceBusy || reconnecting} aria-pressed={camera} onClick={() => void toggleDevice('camera')}>
            {camera ? <CameraOff size={18} /> : <Camera size={18} />}
            {camera ? (isEn ? 'Turn camera off' : 'إيقاف الكاميرا') : (isEn ? 'Turn camera on' : 'تشغيل الكاميرا')}
          </Button>
          <Button type="button" variant="outline" disabled={deviceBusy || reconnecting} aria-pressed={microphone} onClick={() => void toggleDevice('microphone')}>
            {microphone ? <MicOff size={18} /> : <Mic size={18} />}
            {microphone ? (isEn ? 'Mute microphone' : 'كتم المايك') : (isEn ? 'Enable microphone' : 'تشغيل المايك')}
          </Button>
        </>}
        {connected && audioBlocked && <Button type="button" variant="outline" onClick={() => {
          void roomRef.current?.startAudio().catch(() => setError(isEn ? 'Unable to start audio.' : 'تعذر تشغيل الصوت.'));
        }}>{isEn ? 'Enable sound' : 'تشغيل الصوت'}</Button>}
        {connected && <Button type="button" variant="outline" onClick={disconnect}>{isEn ? 'Leave room' : 'مغادرة الغرفة'}</Button>}
      </div>
    </section>
  );
}
