---
name: bosla-production-readiness
description: Check Bosla release readiness, builds, migrations, worker health, backup restoration and deployment evidence.
---

# Bosla production readiness

- Read package.json and docker-compose.prod.yml.
- Check typecheck, lint, isolated Vitest suites and Next production build before Playwright.
- Inspect apps/api/test/e2e-server.ts for local ports and temporary database setup.
- Review infrastructure/scripts/backup-db.sh, backup-media.sh and verify-backup-restore.sh.
- Confirm scheduled runs and restoration only from dated evidence or a disposable restore.
- Never run a restore against an active database.
- Record revision, commands, counts, skipped checks, external dependencies and rollback plan.
- Distinguish local results from deployed health.
