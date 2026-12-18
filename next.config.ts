import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  outputFileTracingRoot: process.cwd(),
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "Content-Security-Policy", value: "connect-src 'self' wss://*.livekit.cloud https://*.livekit.cloud; worker-src 'self' blob:; object-src 'none'; frame-ancestors 'none'" },
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "Permissions-Policy", value: "camera=(self), microphone=(self), display-capture=(self), geolocation=()" },
      ],
    }];
  },
  serverExternalPackages: ["@cursor/sdk", "pdfjs-dist"],
};

export default nextConfig;
