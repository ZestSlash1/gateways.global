import type { NextConfig } from "next";

const securityHeaders = [
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https:",
      "font-src 'self' data:",
      "connect-src 'self' https:",
      "frame-ancestors 'none'",
    ].join("; "),
  },
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains; preload",
  },
  {
    key: "X-Frame-Options",
    value: "DENY",
  },
];

const nextConfig: NextConfig = {
  experimental: {
    // The proxy (middleware) buffers each request body in memory, capped at
    // 10 MB by default; past that the body is silently truncated and the route
    // then rejects it as malformed. Campaign launches POST the recipient list
    // in the body, so a large upload (e.g. ~21k leads with merge columns is
    // ~15 MB) failed with a confusing "Validation failed". Raise the cap so
    // realistic lists go through; very large lists should still be sent in
    // row-range slices from the audience step.
    proxyClientMaxBodySize: "48mb",
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;
