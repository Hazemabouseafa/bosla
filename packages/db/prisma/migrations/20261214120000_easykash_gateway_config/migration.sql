-- Seed disabled-by-default EasyKash (easykash.net) PaymentGatewayConfig row while preserving existing gateways
ALTER TYPE "PaymentChannel" ADD VALUE IF NOT EXISTS 'EASYKASH';

INSERT INTO "PaymentGatewayConfig" ("id", "providerKey", "isEnabled", "mode", "currency", "publicConfig")
VALUES
  ('gw_easykash_default', 'EASYKASH', false, 'LIVE', 'EGP', '{"paymentOptions":[2,3,4,5,6],"cashExpiry":3}'::jsonb)
ON CONFLICT ("providerKey") DO NOTHING;
