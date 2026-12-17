import { expect, it } from 'vitest';
import { hashSessionToken } from '../../core/guards';
import { VideoCaptionsAndAnalyticsService } from './video-captions-analytics.service';

it('binds private streams to the issuing browser session and permits signed visitor previews', async () => {
  const session = { userId: 'student', tokenHash: hashSessionToken('original'), revokedAt: null as Date | null, expiresAt: new Date(Date.now()+60000) };
  const service: VideoCaptionsAndAnalyticsService = Object.assign(Object.create(VideoCaptionsAndAnalyticsService.prototype),
    { prisma: { session: { findUnique: async () => session } } });
  const payload = { userId: 'student', sessionId: 'session', videoAssetId: 'asset', exp: Date.now()+60000 };
  await expect(service.assertPlaybackSessionAlive(payload)).rejects.toThrow();
  await expect(service.assertPlaybackSessionAlive(payload, 'other')).rejects.toThrow();
  await service.assertPlaybackSessionAlive(payload, 'original');
  session.revokedAt = new Date();
  await expect(service.assertPlaybackSessionAlive(payload, 'original')).rejects.toThrow();
  await service.assertPlaybackSessionAlive({ ...payload, sessionId: undefined, userId: 'visitor' });
});
