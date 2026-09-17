// next.config.mjs

let userConfig = undefined
try {
  // Optional user overrides (kept from your original)
  userConfig = await import('./v0-user-next.config')
} catch { }

/** @type {import('next').NextConfig} */
const nextConfig = {
  // ✅ Generate .next/standalone for Docker/Cloud Run
  output: 'standalone',

  // pdfjs-dist resolves workers via relative paths; bundling into vendor-chunks breaks
  // "Cannot find module './pdf.worker.js'" in API routes (position-aware footnote parsing).
  serverExternalPackages: ['pdfjs-dist'],

  outputFileTracingIncludes: {
    '/api/**/*': ['./lib/paper_search/data/sjr-journals.json'],
  },

  eslint: { ignoreDuringBuilds: true },
  typescript: { ignoreBuildErrors: true },

  images: { unoptimized: true },

  experimental: {
    webpackBuildWorker: true,
    parallelServerBuildTraces: true,
    parallelServerCompiles: true,
    // Tree-shake large icon/data packages (only bundle used exports)
    optimizePackageImports: ['lucide-react', 'date-fns'],
  },

  // Move deprecated options to root level
  skipMiddlewareUrlNormalize: true,
  skipTrailingSlashRedirect: true,

  // ⚠ Only expose PUBLIC vars here. Server-only secrets should be read via process.env at runtime.
  env: {
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
  },

  trailingSlash: false,

  webpack: (config) => {
    // Ensure pdfjs-dist doesn't try to pull native canvas
    config.resolve.alias.canvas = false
    return config
  },
}

// Merge optional user overrides
mergeConfig(nextConfig, userConfig)

function mergeConfig(base, user) {
  if (!user) return
  for (const key in user) {
    if (typeof base[key] === 'object' && base[key] !== null && !Array.isArray(base[key])) {
      base[key] = { ...base[key], ...user[key] }
    } else {
      base[key] = user[key]
    }
  }
}

export default nextConfig