import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Shared TypeScript source (dates, domain labels, the mobile API contract).
  transpilePackages: ["@satisfy/core"],
  // Self-contained server bundle for the Docker image.
  output: "standalone",
  // The how-to guide PDFs that /admin/guides/<file> serves (src/lib/guides.ts).
  outputFileTracingIncludes: { "/admin/guides/*": ["./docs/guides/pdf/*.pdf"] },
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          // Only this site and Awhina Tech's may show it in a frame.
          { key: "Content-Security-Policy", value: "frame-ancestors 'self' https://awhinatech.nz https://*.awhinatech.nz" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
        ],
      },
    ];
  },
};

export default nextConfig;
