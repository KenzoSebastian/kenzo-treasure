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
 * - Catatan yang tidak lolos validasi perangkat (misal nominal di atas batas baru Rp 2 miliar,
 *   audit No 20) gagal permanen: tampil `failed` beserta pesan validasinya dan tidak pernah
 *   dikirim, termasuk saat "Coba lagi", karena server pasti menolaknya.
 */

import {
  createTransactionSchema,
  transactionMethodSchema,
  type CreateTransactionInput,
} from "@/schemas/transaction.schema";

export const OFFLINE_QUEUE_EVENT = "kenzo:offline-queue-changed";
/** Satu ID untuk semua kabar antrean, agar pesan baru menggantikan yang lama. */
export const OFFLINE_TOAST_ID = "offline-sync";
/** Satu ID untuk toast Batal/Undo transaksi agar pesan pembatalan tidak menumpuk. */
export const TRANSACTION_UNDO_TOAST_ID = "transaction-undo";
/** Reset eksplisit field opsional Sonner karena update dengan ID yang sama mewarisi props lama. */
export const TRANSACTION_UNDO_TOAST_RESET = {
  id: TRANSACTION_UNDO_TOAST_ID,
  description: undefined,
  action: undefined,
  icon: undefined,
} as const;
const KEY_PREFIX = "kenzo:offline-tx";

export type QueuedTransactionInput = CreateTransactionInput & {
  clientId: string;
};

export interface QueuedTransaction {
  payload: QueuedTransactionInput;
  queuedAt: number;
  status: "pending" | "failed";
  error?: string;
  /**
   * `true` bila payload tidak lolos `createTransactionSchema`. Isinya hanya untuk ditampilkan
   * dan dihapus pengguna; `flushQueue` tidak pernah mengirimnya.
   */
  invalid?: boolean;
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
      if (!parsed.success) {
        // Audit No 20: dulu entri seperti ini dilewati diam-diam, sehingga transaksi lama di atas
        // batas nominal baru hilang dari daftar tapi tetap tertinggal di localStorage. Tampilkan
        // sebagai gagal agar pengguna melihat alasannya dan bisa menghapusnya.
        const invalidItem = toInvalidItem(raw, parsed.error.issues[0]?.message);
        if (invalidItem) items.push(invalidItem);
        continue;
      }
      if (!parsed.data.clientId) continue;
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

/**
 * Menyusun entri gagal permanen dari catatan yang tidak lolos validasi. Mengembalikan `null`
 * untuk catatan yang benar-benar rusak (bukan objek atau tanpa `clientId`): tanpa `clientId`
 * entri tidak bisa dihapus lewat `removeQueuedTransactions`, jadi tetap dilewati.
 */
function toInvalidItem(
  raw: unknown,
  message: string | undefined
): QueuedTransaction | null {
  if (!raw || typeof raw !== "object") return null;
  const record = raw as { payload?: unknown; queuedAt?: unknown };
  if (!record.payload || typeof record.payload !== "object") return null;
  const payload = record.payload as Record<string, unknown>;
  if (typeof payload.clientId !== "string" || !payload.clientId) return null;

  const amount = Number(payload.amount);
  return {
    payload: {
      clientId: payload.clientId,
      categoryId: typeof payload.categoryId === "string" ? payload.categoryId : "",
      amount: Number.isFinite(amount) ? amount : 0,
      date: typeof payload.date === "string" ? payload.date : "",
      description:
        typeof payload.description === "string" ? payload.description : "",
      method: transactionMethodSchema.safeParse(payload.method).data ?? "qris",
    },
    queuedAt: Number(record.queuedAt) || 0,
    status: "failed",
    error: message ?? "Data transaksi tidak valid.",
    invalid: true,
  };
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
 * Mengeluarkan satu transaksi dari antrean offline jika masih tersimpan di perangkat.
 * Mengembalikan `false` bila entri sudah tidak ada di antrean (misal sudah terkirim).
 */
export function cancelQueuedTransaction(
  userId: string,
  clientId: string,
  storage: QueueStorage | null = browserStorage()
): boolean {
  if (!storage) return false;
  const key = itemKey(userId, clientId);
  if (storage.getItem(key) === null) return false;
  storage.removeItem(key);
  notifyQueueChanged();
  return true;
}

export type CancelExpenseOutcome =
  | { outcome: "removed_from_queue" }
  | { outcome: "deleted_from_server" }
  | { outcome: "failed"; error?: string };

/**
 * Membatalkan pengeluaran yang sempat masuk antrean offline: hapus dari antrean bila
 * belum terkirim, atau hapus di server jika sinkronisasi sudah lebih dulu menyimpannya.
 */
export async function cancelQueuedOrSavedTransaction(params: {
  userId: string;
  clientId: string;
  storage?: QueueStorage | null;
  deleteSaved: (
    transactionId: string
  ) => Promise<{ success: boolean; error?: string }>;
}): Promise<CancelExpenseOutcome> {
  const storage =
    params.storage === undefined ? browserStorage() : params.storage;
  if (cancelQueuedTransaction(params.userId, params.clientId, storage)) {
    return { outcome: "removed_from_queue" };
  }

  try {
    const res = await params.deleteSaved(params.clientId);
    if (res.success) return { outcome: "deleted_from_server" };
    return { outcome: "failed", error: res.error };
  } catch {
    return { outcome: "failed" };
  }
}

/**
 * Mengirim antrean berurutan. Berhenti saat gagal sementara (sisanya tetap `pending`),
 * tetapi lanjut ke transaksi berikutnya bila satu transaksi ditolak server.
 */
export async function flushQueue(
  userId: string,
  send: SendTransaction,
  options: {
    includeFailed?: boolean;
    storage?: QueueStorage | null;
    onCancelInFlight?: (payload: QueuedTransactionInput) => Promise<void>;
  } = {}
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
    if (item.invalid) continue;
    if (item.status === "failed" && !options.includeFailed) continue;

    const key = itemKey(userId, item.payload.clientId);
    // Bisa dibatalkan pengguna ("Batal") saat item sebelumnya sedang menunggu respons server.
    if (storage.getItem(key) === null) continue;

    let response: Awaited<ReturnType<SendTransaction>>;
    try {
      response = await send(item.payload);
    } catch {
      result.interrupted = true;
      break;
    }

    // Jika pengguna menekan "Batal" saat request sedang dikirim, jangan hidupkan lagi
    // entri di localStorage dan batalkan hasil yang terlanjur tersimpan di server.
    if (storage.getItem(key) === null) {
      if (response.success && options.onCancelInFlight) {
        await options.onCancelInFlight(item.payload).catch(() => {});
      }
      continue;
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
      storage.removeItem(key);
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
