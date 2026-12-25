---
name: bosla-lms-workflows
description: Validate Bosla learner, instructor, administrator and company journeys from course authoring through certificates.
---

# Bosla lms workflows

- Start from apps/web/e2e/dashboard-workflow.spec.ts, study-desk.spec.ts and company-edit.spec.ts.
- Trace draft, publish, browse, enroll, progress, reload, completion and certificate download with separate users.
- Check path titles after renaming and ensure guests cannot mark progress.
- Validate PDF content type and magic bytes, language, learner and course names.
- Verify company registration and consultation follow distinct workflows.
- Reproduce failures in the smallest relevant API integration test before changing shared state.
