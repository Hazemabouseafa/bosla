---
name: bosla-security-review
description: Review Bosla authorization, session handling, OTP recovery, audit events and content access defensively.
---

# Bosla security review

- Build a role matrix for guest, student, instructor, company and administrator.
- Compare API guards and service ownership checks with navigation in apps/web/src.
- Use isolated fixtures for allowed and denied paths, including expired sessions and a second organization.
- Check redaction in audit records and provider failures.
- Run whatsapp-otp.integration.test.ts and audit-regressions.integration.test.ts.
- Use local test providers and masked identifiers.
- Document which assertions were executed and which require production configuration.
