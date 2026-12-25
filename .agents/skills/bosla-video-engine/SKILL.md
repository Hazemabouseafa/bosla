---
name: bosla-video-engine
description: Diagnose Bosla video uploads, HLS transcoding, protected playback, mobile autoplay and SRT captions.
---

# Bosla video engine

- Trace the asset ID from upload completion through apps/worker/src/transcoder.ts, captions.ts, the API media module and the web player.
- Separate a queued worker, missing rendition, denied access, unsupported codec and autoplay denial.
- Test a short local fixture and verify actual currentTime progression, seeking, muted intro, manual play fallback, caption language and mobile portrait geometry.
- Exercise course-intro-video.spec.ts and worker tests.
- Verify preview and enrolled access separately using local fixtures.
- Keep protected URLs out of reports and preserve entitlement checks.
