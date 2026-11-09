import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

/**
 * Dev only: hosts other than localhost that may use the dev server (a phone on the same Wi-Fi). Set DEV_ALLOWED_ORIGINS in
 * .env as a comma-separated list of hostnames or wildcard patterns (no scheme, no port; `*` = one label, `**` = several),
 * e.g. "192.168.1.128,*.local". Unset: the Mac's .local name and any 192.168.x.x address. See "Test on a phone" in
 * docs/COMMANDS.md. (Read here directly: next.config runs before the app's env() helper exists; Next loads .env first.)
 */
const devOrigins = (process.env.DEV_ALLOWED_ORIGINS ?? "*.local,192.168.*.*")
  .split(",")
  .map((o) => o.trim().replace(/^https?:\/\//, "").replace(/[:/].*$/, ""))
  .filter(Boolean);

const nextConfig: NextConfig = {
  output: "standalone", // small self-contained server for the Docker image
  cacheComponents: true,
  partialPrefetching: true,
  allowedDevOrigins: devOrigins,
  async headers() {
    return [
      {
        // The service worker must never be served stale, or fixes can't reach installed apps.
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          // connect-src: the worker fetches the map files itself (it keeps them for offline use).
          { key: "Content-Security-Policy", value: "default-src 'self'; script-src 'self'; connect-src 'self' https://tiles.openfreemap.org" },
        ],
      },
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
        ],
      },
    ];
  },
};

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

export default withNextIntl(nextConfig);
