import { getAutomationImageRemotePatterns } from './src/lib/automationImage.js';

// Railway/CI builders OOM easily when Next spins many webpack/static workers.
const isConstrainedBuild = Boolean(
  process.env.CI ||
    process.env.RAILWAY_ENVIRONMENT ||
    process.env.RAILWAY_PROJECT_ID ||
    process.env.RAILPACK === '1'
);

/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    // MCQ extractor uploads PDFs via /api/mcq-extractor/extract (middleware buffers the body).
    middlewareClientMaxBodySize: '50mb',
    // Official Next memory guide: fewer workers + webpack memory opts.
    ...(isConstrainedBuild ? { cpus: 1 } : {}),
    webpackMemoryOptimizations: true,
  },
  productionBrowserSourceMaps: false,
  images: {
    remotePatterns: getAutomationImageRemotePatterns(),
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
        ],
      },
    ];
  },
};

export default nextConfig;
