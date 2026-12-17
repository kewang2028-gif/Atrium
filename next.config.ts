import type { NextConfig } from "next";

const isProd = process.env.NODE_ENV === "production";

// The browser talks only to this app; Supabase is called from the server.
// The Supabase origin stays in connect-src in case a client component uses
// the browser client. Inline scripts and styles are allowed because Next.js
// streams inline bootstrap scripts and a nonce-based policy would make every
// page dynamic; there is no third-party script, so 'self' plus inline is the
// whole surface. Development adds 'unsafe-eval' (React debugging) and the
// hot-reload websocket.
const supabaseOrigin = (() => {
  try {
    return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").origin;
  } catch {
    return "";
  }
})();

const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isProd ? "" : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  `connect-src 'self'${supabaseOrigin ? ` ${supabaseOrigin}` : ""}${isProd ? "" : " ws: wss:"}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(isProd ? ["upgrade-insecure-requests"] : []),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  ...(isProd ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }] : []),
];

// Tailwind runs through PostCSS (postcss.config.mjs), which both bundlers read.
// The dev and build scripts use webpack with Next.js's WebAssembly compiler
// because Windows Smart App Control blocks the native one on this machine
// (see README, "Failed to load SWC binary").
const nextConfig: NextConfig = {
  cacheComponents: true,
  devIndicators: { position: "bottom-right" },
  partialPrefetching: true,
  poweredByHeader: false,
  // Operating statement uploads (limit 8 MB per file) are posted to a server
  // action; the default request limit is 1 MB. Kept below the proxy's 10 MB
  // body buffer so the request is never truncated.
  experimental: {
    serverActions: { bodySizeLimit: "9mb" },
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
