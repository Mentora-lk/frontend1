/** @type {import('next').NextConfig} */
const nextConfig = {
  async rewrites() {
    return [
      { source: "/admin/:path*", destination: "/dashboard/admin/:path*" },
      { source: "/banner.jpg", destination: "/images/hero/banner.jpg" },
      ...[1, 2, 3, 4].map((number) => ({
        source: `/class${number}.jpg`,
        destination: `/images/courses/class${number}.jpg`,
      })),
    ];
  },
  eslint: {
    ignoreDuringBuilds: true,
  },
};

module.exports = nextConfig;
