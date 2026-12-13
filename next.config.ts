import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";

/**
 * Content Security Policy, masih `Report-Only` (audit No 50, Keputusan K4): tidak memblokir
 * apa pun sampai terbukti aman untuk ditegakkan. Saat ini belum dipasang endpoint pelaporan
 * (`report-to`/`report-uri`); penambahan endpoint laporan terkontrol masuk backlog sebelum
 * enforcement karena browser dapat mengabaikan kebijakan Report-Only tanpa tujuan laporan.
 * - Script inline bawaan Next.js butuh `'unsafe-inline'` karena aplikasi tidak memakai nonce.
 *   `'unsafe-eval'` hanya untuk dev (dipakai React saat development).
 * - `img-src https:`: foto wishlist boleh berupa URL gambar dari situs lain.
 * - `upgrade-insecure-requests` sengaja tidak dipasang: diabaikan pada mode Report-Only, dan
 *   saat ditegakkan akan memutus akses lewat alamat LAN (`http://`) ketika diuji di ponsel.
 */
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data: https:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

/** Header keamanan untuk semua rute (audit No 50, Keputusan K4). */
const securityHeaders = [
  // Aplikasi keuangan tidak boleh dimuat di iframe situs lain (clickjacking).
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Kamera, mikrofon, dan lokasi tidak dipakai aplikasi.
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Content-Security-Policy-Report-Only", value: contentSecurityPolicy },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
