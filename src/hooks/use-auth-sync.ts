"use client";

import * as React from "react";
import { useRouter } from "next/navigation";

/**
 * Sinkronisasi sesi antar-tab (audit No 60, Keputusan K3).
 *
 * Masalah: logout di tab A tidak menyentuh tab B. Tab B tetap menampilkan saldo dan
 * transaksi dari render terakhirnya sampai pengguna me-refresh manual.
 *
 * Dua lapis pengaman:
 * 1. `BroadcastChannel("auth")`: tab yang logout mengirim pesan; tab lain di browser yang
 *    sama langsung pindah ke `/login`.
 * 2. `visibilitychange`: tab yang kembali terlihat setelah cukup lama tersembunyi memanggil
 *    `router.refresh()`. Bila sesi sudah habis (logout di perangkat lain, token dicabut,
 *    atau pesan channel terlewat karena tab dibekukan OS), `src/proxy.ts` mengarahkan
 *    permintaan render ulang itu ke `/login`.
 *
 * Logika murni (bentuk pesan dan keputusan refresh) dipisah dari hook agar bisa diuji
 * dengan `bun:test` tanpa DOM.
 */

export const AUTH_CHANNEL_NAME = "auth";

/**
 * Tab harus tersembunyi minimal selama ini sebelum dicek ulang saat kembali aktif.
 * 30 detik: pindah aplikasi sebentar di HP (balas chat, lihat notifikasi) tidak memicu
 * render ulang server berkali-kali, tetapi tab yang ditinggal lebih lama tetap dicek
 * sebelum angka lamanya sempat dibaca terlalu lama.
 */
export const VISIBILITY_REFRESH_THRESHOLD_MS = 30_000;

export interface AuthLogoutMessage {
  type: "logout";
  /** ID tab pengirim, agar tab yang logout tidak memproses pesannya sendiri. */
  tabId: string;
}

let currentTabId: string | null = null;

/**
 * ID acak per pemuatan halaman. Sengaja tidak memakai `crypto.randomUUID()` karena fungsi
 * itu tidak tersedia di konteks non-HTTPS (misal uji di HP lewat IP LAN). ID ini bukan
 * rahasia; cukup unik untuk membedakan tab.
 */
export function getTabId(): string {
  if (!currentTabId) {
    currentTabId = `${Date.now().toString(36)}-${Math.random()
      .toString(36)
      .slice(2, 10)}`;
  }
  return currentTabId;
}

export function createLogoutMessage(tabId: string): AuthLogoutMessage {
  return { type: "logout", tabId };
}

/**
 * Pesan logout yang sah dari tab LAIN. Pesan asing di channel yang sama, bentuk rusak,
 * atau pesan dari tab ini sendiri diabaikan.
 */
export function isForeignLogoutMessage(
  data: unknown,
  ownTabId: string
): data is AuthLogoutMessage {
  if (typeof data !== "object" || data === null) return false;
  const message = data as Record<string, unknown>;
  return (
    message.type === "logout" &&
    typeof message.tabId === "string" &&
    message.tabId.length > 0 &&
    message.tabId !== ownTabId
  );
}

/** `hiddenAt` null berarti tab tidak tercatat pernah tersembunyi, jadi tidak perlu refresh. */
export function shouldRefreshOnVisible(
  hiddenAt: number | null,
  now: number,
  thresholdMs: number = VISIBILITY_REFRESH_THRESHOLD_MS
): boolean {
  if (hiddenAt === null) return false;
  return now - hiddenAt >= thresholdMs;
}

/**
 * Kirim pesan logout ke tab lain. Dipanggil hanya setelah server action `logout` sukses.
 * Aman di browser tanpa `BroadcastChannel`: tab lain lalu bergantung pada cek
 * `visibilitychange`. Channel langsung ditutup; pesan yang sudah dikirim tetap sampai.
 */
export function broadcastLogout(): void {
  if (typeof BroadcastChannel === "undefined") return;
  try {
    const channel = new BroadcastChannel(AUTH_CHANNEL_NAME);
    channel.postMessage(createLogoutMessage(getTabId()));
    channel.close();
  } catch {
    // Gagal mengirim tidak boleh menggagalkan logout di tab ini.
  }
}

export function useAuthSync(): void {
  const router = useRouter();

  React.useEffect(() => {
    const ownTabId = getTabId();
    let channel: BroadcastChannel | null = null;

    if (typeof BroadcastChannel !== "undefined") {
      try {
        channel = new BroadcastChannel(AUTH_CHANNEL_NAME);
        channel.onmessage = (event: MessageEvent<unknown>) => {
          if (!isForeignLogoutMessage(event.data, ownTabId)) return;
          // Navigasi penuh, bukan `router.replace`: seluruh pohon React, state form, dan
          // cache router klien (payload RSC berisi angka keuangan) ikut dibuang. `replace`
          // juga menghapus entri dashboard dari riwayat, jadi tombol Back tidak membuka
          // ulang angka lama dari cache.
          window.location.replace("/login");
        };
      } catch {
        channel = null;
      }
    }

    let hiddenAt: number | null =
      document.visibilityState === "hidden" ? Date.now() : null;

    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now();
        return;
      }
      const shouldRefresh = shouldRefreshOnVisible(hiddenAt, Date.now());
      hiddenAt = null;
      // Render ulang lewat server; proxy mengarahkan ke `/login` bila sesi sudah habis.
      // Saat offline dilewati (temuan review): refresh yang gagal membuat Next jatuh ke
      // navigasi penuh, dan tanpa jaringan itu berakhir di halaman error browser, padahal
      // aplikasi masih bisa dipakai lewat antrean offline. Begitu online kembali,
      // `useOfflineSync` sudah memanggil `router.refresh()` sendiri.
      if (shouldRefresh && navigator.onLine) router.refresh();
    };

    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      if (channel) {
        channel.onmessage = null;
        channel.close();
      }
    };
  }, [router]);
}
