import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'i.vimeocdn.com',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://tvsafusrasfzubiujavk.supabase.co').hostname,
        port: '',
        pathname: '/storage/v1/object/public/center-logos/**',
      },
    ],
  },

  // Security headers
  async headers() {
    return [
      {
        // Aplicar a totes les rutes
        source: '/:path*',
        headers: [
          {
            key: 'X-Frame-Options',
            value: 'SAMEORIGIN', // Prevenir clickjacking
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff', // Prevenir MIME sniffing
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin', // Control de referrer
          },
          {
            key: 'X-DNS-Prefetch-Control',
            value: 'on', // Permetre DNS prefetch per rendiment
          },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=()', // Restringir permisos innecessaris
          },
        ],
      },
      {
        // Els enllaços d’invitació i recuperació poden contenir un codi d’un sol ús.
        source: '/auth/:path*',
        headers: [
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'Cache-Control', value: 'private, no-store' },
        ],
      },
    ];
  },
};

export default nextConfig;
