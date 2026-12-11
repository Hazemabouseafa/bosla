# Business training and hosted checkout

Apply the Prisma migration before deploying the new API and web builds. It adds the international course price and the two hosted payment channels.

- Phone registration requires an enabled, connected ArabyBot account with the registration verification policy enabled. Enable WhatsApp password recovery and configure Google sign-in in Admin settings. Existing unverified pending registrations retain their original activation path.
- Business contacts sign in using an ordinary account and submit one of the two forms at /business-training. The submission is listed under Leads in CRM and active super admins receive a notification.
- Set the fixed USD amount in the admin Course Wizard. The public price uses the Cloudflare country header when present and supports an explicit market choice. USD purchases are currently routed to contact since the existing cart accounting, discounts and allocations are denominated in EGP.
- Geidea and EasyKash options are for course-cart purchases in EGP. They appear after their enable flag and merchant credentials are configured. Keep the flags disabled until the corresponding merchant can complete a checkout and a signed callback in its approved test environment.
- Register the EasyKash callback from the merchant dashboard at /api/v1/commerce/webhooks/easykash on the public platform. Geidea receives the public callback URL dynamically from the HTTPS APP_URL value.
- Callbacks are signed, bound to a persisted payment reference and amount, and processed through the existing order settlement flow. A browser return never grants course access.
