import { createHmac } from 'node:crypto';
import type { OtpHttpTransport } from '../src/modules/whatsapp-otp/otp-provider.interface';

interface MockOtpSession {
  requestId: string;
  phone: string;
  code: string;
  status: 'pending' | 'verified' | 'expired' | 'consumed';
  attempts: number;
  expiresAt: string;
  verifiedAt?: string;
}

export class MockArabyBotGateway {
  publicKey = 'ab_otp_test_public_key_2026';
  secretKey = 'sk_otp_test_hmac_secret_2026';
  requireHmac = true;
  nextMode: 'ok' | 'timeout' | 'unavailable' | 'force_expired' = 'ok';
  requests: Array<{
    url: string;
    method: 'GET' | 'POST';
    headers: Record<string, string>;
    body?: string;
  }> = [];
  sessions = new Map<string, MockOtpSession>();
  seq = 1;

  resetBehavior() {
    this.nextMode = 'ok';
  }

  latestCodeForPhone(phoneE164: string): string | undefined {
    const targetDigits = phoneE164.trim().replace(/^\+/, '');
    const entries = Array.from(this.sessions.values()).reverse();
    return entries.find((s) => s.phone.replace(/^\+/, '') === targetDigits)?.code;
  }

  transport: OtpHttpTransport = async (req) => {
    this.requests.push({
      url: req.url,
      method: req.method,
      headers: { ...req.headers },
      body: req.body,
    });

    if (this.nextMode === 'timeout') {
      const err = new Error('Simulated ArabyBot timeout');
      err.name = 'TimeoutError';
      throw err;
    }

    if (this.nextMode === 'unavailable') {
      return {
        status: 503,
        bodyText: JSON.stringify({
          success: false,
          error_code: 'service_unavailable',
          message: 'ArabyBot upstream unavailable',
        }),
      };
    }

    const reqPublicKey = req.headers['X-Public-Key'];
    if (!reqPublicKey) {
      return {
        status: 401,
        bodyText: JSON.stringify({
          success: false,
          error_code: 'missing_key',
          message: 'Missing X-Public-Key header',
        }),
      };
    }
    if (reqPublicKey !== this.publicKey) {
      return {
        status: 401,
        bodyText: JSON.stringify({
          success: false,
          error_code: 'invalid_key',
          message: 'Invalid public API key',
        }),
      };
    }

    if (this.requireHmac) {
      const sig = req.headers['X-Signature'];
      if (!sig) {
        return {
          status: 401,
          bodyText: JSON.stringify({
            success: false,
            error_code: 'missing_signature',
            message: 'Missing HMAC signature',
          }),
        };
      }
      const expectedSig =
        'sha256=' +
        createHmac('sha256', this.secretKey)
          .update(req.body ?? '', 'utf8')
          .digest('hex');
      if (sig !== expectedSig) {
        return {
          status: 401,
          bodyText: JSON.stringify({
            success: false,
            error_code: 'bad_signature',
            message: 'Invalid HMAC signature',
          }),
        };
      }
    }

    const url = new URL(req.url);
    const pathname = url.pathname;

    if (req.method === 'GET' && pathname.endsWith('/ping')) {
      return {
        status: 200,
        bodyText: JSON.stringify({
          success: true,
          app_name: 'BOSLA Academy Official',
          brand_name: 'BOSLA',
          default_lang: 'ar',
          code_length: 6,
          validity_seconds: 300,
          status: 'active',
        }),
      };
    }

    if (req.method === 'POST' && pathname.endsWith('/send')) {
      const parsed = JSON.parse(req.body || '{}');
      const id = `araby_req_${this.seq++}`;
      const len = Number(parsed.length || 6);
      const code = '73928451'.slice(0, len);
      const expirySec = Number(parsed.expiry_seconds || 300);
      const expiresAt = new Date(Date.now() + expirySec * 1000).toISOString();
      this.sessions.set(id, {
        requestId: id,
        phone: parsed.phone,
        code,
        status: 'pending',
        attempts: 0,
        expiresAt,
      });
      return {
        status: 200,
        bodyText: JSON.stringify({
          success: true,
          request_id: id,
          expires_in: expirySec,
          expires_at: expiresAt,
        }),
      };
    }

    if (req.method === 'POST' && pathname.endsWith('/verify')) {
      const parsed = JSON.parse(req.body || '{}');
      const sess = this.sessions.get(parsed.request_id);
      if (!sess) {
        return {
          status: 404,
          bodyText: JSON.stringify({
            success: false,
            error_code: 'not_found',
            message: 'Request not found',
          }),
        };
      }
      if (this.nextMode === 'force_expired' || sess.status === 'expired') {
        sess.status = 'expired';
        return {
          status: 410,
          bodyText: JSON.stringify({
            success: false,
            error_code: 'expired',
            message: 'Code expired',
          }),
        };
      }
      if (sess.status === 'verified' || sess.status === 'consumed') {
        return {
          status: 410,
          bodyText: JSON.stringify({
            success: false,
            error_code: 'already_resolved',
            message: 'Already verified',
          }),
        };
      }
      sess.attempts += 1;
      if (parsed.code !== sess.code) {
        if (sess.attempts >= 5) {
          return {
            status: 429,
            bodyText: JSON.stringify({
              success: false,
              error_code: 'too_many_attempts',
              message: 'Too many attempts',
            }),
          };
        }
        return {
          status: 401,
          bodyText: JSON.stringify({
            success: false,
            error_code: 'invalid_code',
            attempts_remaining: Math.max(0, 5 - sess.attempts),
            message: 'Invalid code',
          }),
        };
      }
      sess.status = 'verified';
      sess.verifiedAt = new Date().toISOString();
      return {
        status: 200,
        bodyText: JSON.stringify({
          success: true,
          request_id: sess.requestId,
          phone: sess.phone,
          verified_at: sess.verifiedAt,
        }),
      };
    }

    if (req.method === 'POST' && pathname.endsWith('/resend')) {
      const parsed = JSON.parse(req.body || '{}');
      const sess = this.sessions.get(parsed.request_id);
      if (!sess) {
        return {
          status: 404,
          bodyText: JSON.stringify({
            success: false,
            error_code: 'not_found',
            message: 'Request not found',
          }),
        };
      }
      sess.expiresAt = new Date(Date.now() + 300_000).toISOString();
      return {
        status: 200,
        bodyText: JSON.stringify({
          success: true,
          request_id: sess.requestId,
          expires_in: 300,
          expires_at: sess.expiresAt,
        }),
      };
    }

    if (req.method === 'GET' && pathname.includes('/status/')) {
      const id = pathname.split('/status/')[1] || '';
      const sess = this.sessions.get(id);
      if (!sess) {
        return {
          status: 404,
          bodyText: JSON.stringify({
            success: false,
            error_code: 'not_found',
            message: 'Request not found',
          }),
        };
      }
      return {
        status: 200,
        bodyText: JSON.stringify({
          success: true,
          request_id: sess.requestId,
          status: sess.status,
          attempts: sess.attempts,
          expires_at: sess.expiresAt,
          verified_at: sess.verifiedAt ?? null,
        }),
      };
    }

    return { status: 404, bodyText: JSON.stringify({ success: false, error_code: 'not_found' }) };
  };
}
