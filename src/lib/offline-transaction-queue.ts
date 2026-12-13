/**
 * ==============================================================================
 * Kenzo Treasury — Antrean Transaksi Offline (localStorage)
 * ==============================================================================
 *
 * Menyimpan pengeluaran yang dicatat saat koneksi terputus lalu mengirimnya ulang.
 *
 * - Satu kunci localStorage per transaksi, sehingga dua tab yang menulis bersamaan
 *   tidak saling menimpa seluruh antrean.
 * - Kunci memuat `userId`: antrean akun lain di perangkat yang sama tidak ikut terkirim.
 * - `clientId` menjadi ID baris di server, sehingga pengiriman ulang aman dilakukan
 *   berkali-kali tanpa mencatat transaksi ganda.
 * - Kegagalan sementara (`retryable`: server tidak terjangkau atau sesi belum terbaca)
 *   tetap `pending` dan dicoba lagi.
 * - Penolakan server (misal bulan sudah ditutup) TIDAK menghapus catatan; statusnya
 *   menjadi `failed` sampai pengguna mencoba lagi atau menghapusnya sendiri.
 */

import {
  createTransactionSchema,
  type CreateTransactionInput,
} from "@/schemas/transaction.schema";

export const OFFLINE_QUEUE_EVENT = "kenzo:offline-queue-changed";
/** Satu ID untuk semua kabar antrean, agar pesan baru menggantikan yang lama. */
export const OFFLINE_TOAST_ID = "offline-sync";
const KEY_PREFIX = "kenzo:offline-tx";

export type QueuedTransactionInput = CreateTransactionInput & {
  clientId: string;
};

export interface QueuedTransaction {
  payload: QueuedTransactionInput;
  queuedAt: number;
  status: "pending" | "failed";
  error?: string;
}

type QueueStorage = Pick<
  Storage,
  "getItem" | "setItem" | "removeItem" | "key" | "length"
>;

type SendTransaction = (
  payload: QueuedTransactionInput
) => Promise<
  | { success: true; data?: { relocatedToMonth?: string } }
  | { success: false; error: string; retryable?: boolean }
>;

export interface FlushResult {
  sent: number;
  failed: number;
  /** `true` bila pengiriman terhenti karena koneksi/server tidak terjangkau. */
  interrupted: boolean;
  /**
   * Nama bulan tujuan, satu per transaksi yang dipindah server ke siklus lain karena
   * siklus asalnya sudah berganti selama tertahan di perangkat (audit U4).
   */
  relocatedMonths: string[];
}

/**
 * Kalimat untuk toast sinkronisasi bila ada transaksi yang dicatat di bulan lain dari
 * pos yang dipilih saat offline. `undefined` bila tidak ada yang dipindah.
 */
export function describeRelocatedTransactions(
  relocatedMonths: string[]
): string | undefined {
  if (relocatedMonths.length === 0) return undefined;
  const monthNames = [...new Set(relocatedMonths)].join(", ");
  return `${relocatedMonths.length} transaksi dicatat di bulan ${monthNames} sesuai tanggalnya.`;
}

/** localStorage dapat melempar error saat diblokir browser atau mode privat. */
function browserStorage(): QueueStorage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

function notifyQueueChanged() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(OFFLINE_QUEUE_EVENT));
  }
}

const itemKey = (userId: string, clientId: string) =>
  `${KEY_PREFIX}:${userId}:${clientId}`;

/**
 * UUID v4. `crypto.randomUUID` hanya tersedia pada HTTPS/localhost, sedangkan aplikasi
 * juga dibuka lewat alamat LAN saat diuji di ponsel.
 */
export function createClientTransactionId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function writeItem(
  storage: QueueStorage,
  userId: string,
  item: QueuedTransaction
): boolean {
  try {
    storage.setItem(
      itemKey(userId, item.payload.clientId),
      JSON.stringify(item)
    );
    return true;
  } catch {
    return false;
  }
}

/** Mengembalikan `false` bila perangkat menolak menyimpan (penuh atau diblokir). */
export function enqueueTransaction(
  userId: string,
  payload: QueuedTransactionInput,
  storage: QueueStorage | null = browserStorage()
): boolean {
  if (!storage) return false;
  const saved = writeItem(storage, userId, {
    payload,
    queuedAt: Date.now(),
    status: "pending",
  });
  if (saved) notifyQueueChanged();
  return saved;
}

export function readQueue(
  userId: string,
  storage: QueueStorage | null = browserStorage()
): QueuedTransaction[] {
  if (!storage) return [];
  const prefix = `${KEY_PREFIX}:${userId}:`;
  const items: QueuedTransaction[] = [];

  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key?.startsWith(prefix)) continue;
    try {
      const raw = JSON.parse(storage.getItem(key) ?? "null");
      const parsed = createTransactionSchema.safeParse(raw?.payload);
      if (!parsed.success || !parsed.data.clientId) continue;
      items.push({
        payload: { ...parsed.data, clientId: parsed.data.clientId },
        queuedAt: Number(raw.queuedAt) || 0,
        status: raw.status === "failed" ? "failed" : "pending",
        error: typeof raw.error === "string" ? raw.error : undefined,
      });
    } catch {
      // Entri rusak dilewati agar tidak menghalangi transaksi lain.
    }
  }

  return items.sort((a, b) => a.queuedAt - b.queuedAt);
}

export function removeQueuedTransactions(
  userId: string,
  clientIds: string[],
  storage: QueueStorage | null = browserStorage()
): void {
  if (!storage) return;
  for (const clientId of clientIds) {
    storage.removeItem(itemKey(userId, clientId));
  }
  notifyQueueChanged();
}

/**
 * Mengirim antrean berurutan. Berhenti saat gagal sementara (sisanya tetap `pending`),
 * tetapi lanjut ke transaksi berikutnya bila satu transaksi ditolak server.
 */
export async function flushQueue(
  userId: string,
  send: SendTransaction,
  options: { includeFailed?: boolean; storage?: QueueStorage | null } = {}
): Promise<FlushResult> {
  const storage =
    options.storage === undefined ? browserStorage() : options.storage;
  const result: FlushResult = {
    sent: 0,
    failed: 0,
    interrupted: false,
    relocatedMonths: [],
  };
  if (!storage) return result;

  for (const item of readQueue(userId, storage)) {
    if (item.status === "failed" && !options.includeFailed) continue;

    let response: Awaited<ReturnType<SendTransaction>>;
    try {
      response = await send(item.payload);
    } catch {
      result.interrupted = true;
      break;
    }

    if (!response.success && response.retryable) {
      // Yang sebelumnya ditolak kembali `pending` agar ikut pengiriman otomatis.
      writeItem(storage, userId, {
        ...item,
        status: "pending",
        error: undefined,
      });
      result.interrupted = true;
      break;
    }

    if (response.success) {
      storage.removeItem(itemKey(userId, item.payload.clientId));
      result.sent++;
      const relocatedToMonth = response.data?.relocatedToMonth;
      if (relocatedToMonth) result.relocatedMonths.push(relocatedToMonth);
    } else {
      writeItem(storage, userId, {
        ...item,
        status: "failed",
        error: response.error,
      });
      result.failed++;
    }
  }

  notifyQueueChanged();
  return result;
}
