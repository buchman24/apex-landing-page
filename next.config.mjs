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
  // The home page is the static design in public/new/index.html. The previous
  // site (app/page.tsx, /tracks, /community) is still in the repo but no longer
  // reachable; it is also tagged in git as old-site-2026-12-15. To bring a page
  // back, remove its entry below.
  async rewrites() {
    return {
      beforeFiles: [
        // The -1 Playbook founders' dinner page (public/minus-one), at
        // minus-one.apex.org.il and at /minus-one on the main site.
        {
          source: '/',
          has: [{ type: 'host', value: 'minus-one.apex.org.il' }],
          destination: '/minus-one/index.html',
        },
        { source: '/minus-one', destination: '/minus-one/index.html' },
        { source: '/', destination: '/new/index.html' },
      ],
    }
  },
  async headers() {
    const noindex = [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }]
    return [
      { source: '/minus-one', headers: noindex },
      { source: '/minus-one/:path*', headers: noindex },
      {
        source: '/:path*',
        has: [{ type: 'host', value: 'minus-one.apex.org.il' }],
        headers: noindex,
      },
    ]
  },
  async redirects() {
    return [
      { source: '/new', destination: '/', permanent: false },
      { source: '/tracks', destination: '/', permanent: false },
      { source: '/community', destination: '/', permanent: false },
      { source: '/community/:path*', destination: '/', permanent: false },
    ]
  },
  experimental: {
    webpackBuildWorker: true,
    parallelServerBuildTraces: true,
    parallelServerCompiles: true,
  },
}

if (userConfig) {
  // ESM imports will have a "default" property
  const config = userConfig.default || userConfig

  for (const key in config) {
    if (
      typeof nextConfig[key] === 'object' &&
      !Array.isArray(nextConfig[key])
    ) {
      nextConfig[key] = {
        ...nextConfig[key],
        ...config[key],
      }
    } else {
      nextConfig[key] = config[key]
    }
  }
}

export default nextConfig
