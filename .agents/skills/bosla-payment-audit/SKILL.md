---
name: bosla-payment-audit
description: Audit Bosla checkout, EasyKash inquiry, callbacks, membership renewal, cart settlement and instructor commissions.
---

# Bosla payment audit

- Trace a cart and a membership from apps/api/src/modules/commerce and membership through the provider client, order records, enrollment and worker commission-maturation.ts.
- Compare integer minor units, currency and admin-entered USD price at each boundary.
- Verify quarterly expiry around month ends.
- Confirm duplicate delivery grants access only once and mismatched amounts or references never settle.
- Exercise multi-gateway-payments.integration.test.ts and multi-gateway-hero.spec.ts with isolated provider fixtures.
- Distinguish configured, reachable, matched inquiry, verified callback and settled payment.
- Never log keys, full replies or buyer data.
- Do not initiate a charge or change live credentials as part of an audit.
