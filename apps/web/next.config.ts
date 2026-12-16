import path from 'node:path';
import type { NextConfig } from 'next';

const isProd = process.env.NODE_ENV === 'production';
const connectSrc = isProd
  ? "connect-src 'self' https: wss:"
  : "connect-src 'self' https: wss: http://localhost:* http://127.0.0.1:* ws://localhost:* ws://127.0.0.1:*";

const cspHeader = [
  "default-src 'self'",
  isProd
    ? "script-src 'self' 'unsafe-inline' https://accounts.google.com"
    : "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://accounts.google.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data: https://fonts.gstatic.com",
  "media-src 'self' blob: data:",
  "worker-src 'self' blob:",
  "frame-src 'self' https://www.youtube-nocookie.com https://accounts.google.com https://accept.paymob.com https://payments.kashier.io https://gate.sha7nawy.com https://easykash.net https://muse.ai",
  connectSrc,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join('; ');

const isDockerLowMemBuild = process.env.BOSLA_DOCKER_BUILD === 'true';

const nextConfig: NextConfig = {
  output: 'standalone',
  outputFileTracingRoot: path.resolve(__dirname, '../..'),
  serverExternalPackages: ['ip3country'],
  images: {
    unoptimized: true,
  },
  transpilePackages: ['@bosla/shared', '@bosla/ui'],
  ...(isDockerLowMemBuild
    ? {
        eslint: {
          ignoreDuringBuilds: true,
        },
        typescript: {
          ignoreBuildErrors: true,
        },
        experimental: {
          cpus: 1,
          // Keep false so Next.js 15 does not fall back to `Math.max(..., 4)` static
          // workers on 1-2 vCPU hosts where `cpus: 1` matches `defaultConfig.cpus`.
          memoryBasedWorkersCount: false,
          webpackMemoryOptimizations: true,
        },
      }
    : {}),
  async headers() {
    const securityHeaders = [
      { key: 'Content-Security-Policy', value: cspHeader },
      { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'Permissions-Policy', value: 'camera=(self), microphone=(self), geolocation=()' },
      { key: 'Vary', value: 'Cookie' },
      ...(process.env.COOKIE_SECURE === 'true' || process.env.ENABLE_HSTS === 'true'
        ? [
            {
              key: 'Strict-Transport-Security',
              value: 'max-age=31536000; includeSubDomains',
            },
          ]
        : []),
    ];

    return [
      {
        source: '/(.*)',
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;
