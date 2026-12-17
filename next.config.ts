import type { NextConfig } from 'next';

const obsoletePages = [
  '/dashboard', '/sales', '/orders', '/suppliers', '/reports', '/stock', '/packaging',
  '/notifications', '/admin/planning', '/admin/forecasts', '/admin/food-cost',
  '/admin/stock-food-cost', '/admin/integrations', '/admin/legacy-orders',
];

const config: NextConfig = {
  allowedDevOrigins: (process.env.DEV_ALLOWED_ORIGINS ?? '').split(',').map(host => host.trim()).filter(Boolean),
  serverExternalPackages: ['argon2', 'pg', 'pdfkit'],
  experimental: { serverActions: { bodySizeLimit: '10mb' } },
  async redirects() {
    return [
      { source: '/:path*', has: [{ type: 'host', value: 'mrcocotte.com' }], destination: 'https://www.mrcocotte.com/:path*', permanent: true },
      { source: '/admin', destination: '/admin/users', permanent: false },
      ...obsoletePages.map(path => ({
        source: path + '/:path*',
        destination: '/recipes',
        permanent: false,
      })),
    ];
  },
  async headers() {
    return [
      { source: '/(.*)', headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        { key: 'Content-Security-Policy', value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" },
      ] },
      ...['/allergen-chart', '/noticeboard', '/recipes/:path*', '/admin/:path*', '/settings', '/access-denied', '/login', '/reset-password'].map(source => ({
        source, headers: [{ key: 'Cache-Control', value: 'private, no-store' }],
      })),
      { source: '/kitchen-sw.js', headers: [{ key: 'Cache-Control', value: 'no-store' }] },
    ];
  },
};

export default config;
