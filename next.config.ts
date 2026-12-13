import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: false, // évite le double montage du canvas WebGL en développement
  transpilePackages: ['three'],
  async headers() {
    return [
      // Photos, vidéos, musique : revalidées à chaque visite, pour qu'un fichier
      // remplacé sous le même nom apparaisse aussitôt.
      {
        source: '/:dir(photos|videos|music)/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=0, must-revalidate' }],
      },
      {
        source: '/:dir(models|textures)/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=86400' }],
      },
      {
        source: '/fonts/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
    ];
  },
};

export default nextConfig;
