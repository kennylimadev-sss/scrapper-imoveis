/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    serverActions: {
      bodySizeLimit: '2mb',
    },
  },
  // Força Playwright a não usar browsers do sistema (usa os baixados pelo npm)
  env: {
    PLAYWRIGHT_BROWSERS_PATH: '0',
  },
};

export default nextConfig;
