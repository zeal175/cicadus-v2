let userConfig = undefined
try {
  userConfig = await import('./v0-user-next.config')
} catch (e) {
  // ignore error
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  images: {
    unoptimized: true,
  },
  experimental: {
    webpackBuildWorker: true,
    parallelServerBuildTraces: true,
    parallelServerCompiles: true,
  },
  // Add environment variables for runtime access
  env: {
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
  },
  // Ensure proper URL handling in production
  trailingSlash: false,
  // Middleware configuration
  middleware: {
    // Optimize middleware performance
    skipMiddlewareUrlNormalize: true,
    skipTrailingSlashRedirect: true,
  },
  webpack: (config, { isServer }) => {
    // Ensure pdfjs-dist works with webpack
    config.resolve.alias.canvas = false;
    
    // Configure PDF.js worker for both client and server
    if (isServer) {
      // Server-side: completely disable worker by aliasing to empty module
      config.resolve.alias['pdfjs-dist/build/pdf.worker.entry'] = false;
      config.resolve.alias['pdfjs-dist/build/pdf.worker'] = false;
      config.resolve.alias['pdfjs-dist/build/pdf.worker.js'] = false;
      config.resolve.alias['pdfjs-dist/build/pdf.worker.min.js'] = false;
    } else {
      // Client-side: use the bundled worker
      config.resolve.alias['pdfjs-dist/build/pdf.worker.entry'] = 'pdfjs-dist/build/pdf.worker.min.js';
      config.resolve.alias['pdfjs-dist/build/pdf.worker'] = 'pdfjs-dist/build/pdf.worker.min.js';
      config.resolve.alias['pdfjs-dist/build/pdf.worker.js'] = 'pdfjs-dist/build/pdf.worker.min.js';
    }
    
    return config;
  },
}

mergeConfig(nextConfig, userConfig)

function mergeConfig(nextConfig, userConfig) {
  if (!userConfig) {
    return
  }

  for (const key in userConfig) {
    if (
      typeof nextConfig[key] === 'object' &&
      !Array.isArray(nextConfig[key])
    ) {
      nextConfig[key] = {
        ...nextConfig[key],
        ...userConfig[key],
      }
    } else {
      nextConfig[key] = userConfig[key]
    }
  }
}

export default nextConfig
