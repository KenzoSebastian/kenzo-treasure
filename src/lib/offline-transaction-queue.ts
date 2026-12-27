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
 * - Pembatalan ditulis eksplisit sebagai `status: "cancelled"` (PLANINTEGRITASUANG K1/B1),
 *   tidak lagi ditebak dari hilangnya entri di storage (yang bisa berarti sudah diurus
 *   tab lain).
 * - Penanda `neverSent: true` hanya diberikan saat dicatat dalam keadaan jelas offline
 *   dan dihapus SEBELUM pengiriman pertama dimulai, sehingga tab yang ditutup di tengah
 *   jalan tidak meninggalkan catatan yang mengaku belum pernah dikirim.
 * - Catatan versi lama tanpa `neverSent` diperlakukan sebagai mungkin sudah sampai server (R5).
 * - Kegagalan sementara (`retryable`: server tidak terjangkau atau sesi belum terbaca)
 *   tetap `pending` (atau tetap `cancelled` untuk pembatalan) dan dicoba lagi.
 * - Penolakan server (misal bulan sudah ditutup) TIDAK menghapus catatan `pending`;
 *   statusnya menjadi `failed` sampai pengguna mencoba lagi atau menghapusnya sendiri.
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
const KEY_PREFIX = "kenzo:offline-tx";

export type QueuedTransactionInput = CreateTransactionInput & {
  clientId: string;
};

export type QueuedTransactionStatus = "pending" | "failed" | "cancelled";

export interface QueuedTransaction {
  payload: QueuedTransactionInput;
  queuedAt: number;
  status: QueuedTransactionStatus;
  error?: string;
  /**
   * `true` hanya saat dicatat ketika perangkat jelas offline dan belum pernah dikirim.
   * Dihapus sebelum request pertama dikirim ke server.
   */
  neverSent?: boolean;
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
  | { success: true; data?: { relocatedToMonth?: string }; isReplay?: boolean }
  | { success: false; error: string; retryable?: boolean }
>;

type CancelTransaction = (
  payload: QueuedTransactionInput
) => Promise<
  | { success: true; data?: { outcome: "deleted" | "never_saved" } }
  | { success: false; error: string; retryable?: boolean }
>;

export interface FlushResult {
  sent: number;
  failed: number;
  cancelled: number;
  /** Pembatalan menunggu yang ditolak permanen oleh server (misal bulan sudah ditutup). */
  cancelFailed: number;
  cancelFailureReasons: string[];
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

function parseStoredItem(rawText: string | null): QueuedTransaction | null {
  if (rawText === null) return null;
  try {
    const raw = JSON.parse(rawText);
    const parsed = createTransactionSchema.safeParse(raw?.payload);
    if (!parsed.success) {
      // Audit No 20: dulu entri seperti ini dilewati diam-diam, sehingga transaksi lama di atas
      // batas nominal baru hilang dari daftar tapi tetap tertinggal di localStorage. Tampilkan
      // sebagai gagal agar pengguna melihat alasannya dan bisa menghapusnya.
      return toInvalidItem(raw, parsed.error.issues[0]?.message);
    }
    if (!parsed.data.clientId) return null;
    const status: QueuedTransactionStatus =
      raw.status === "cancelled"
        ? "cancelled"
        : raw.status === "failed"
          ? "failed"
          : "pending";
    return {
      payload: { ...parsed.data, clientId: parsed.data.clientId },
      queuedAt: Number(raw.queuedAt) || 0,
      status,
      error: typeof raw.error === "string" ? raw.error : undefined,
      ...(status !== "cancelled" && raw.neverSent === true
        ? { neverSent: true }
        : {}),
    };
  } catch {
    // Entri rusak dilewati agar tidak menghalangi transaksi lain.
    return null;
  }
}

function readSingleItem(
  storage: QueueStorage,
  userId: string,
  clientId: string
): QueuedTransaction | null {
  return parseStoredItem(storage.getItem(itemKey(userId, clientId)));
}

/** Mengembalikan `false` bila perangkat menolak menyimpan (penuh atau diblokir). */
export function enqueueTransaction(
  userId: string,
  payload: QueuedTransactionInput,
  storage: QueueStorage | null = browserStorage(),
  options: { neverSent?: boolean } = {}
): boolean {
  if (!storage) return false;
  const saved = writeItem(storage, userId, {
    payload,
    queuedAt: Date.now(),
    status: "pending",
    ...(options.neverSent ? { neverSent: true } : {}),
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
    const item = parseStoredItem(storage.getItem(key));
    if (item) items.push(item);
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
 * Mengeluarkan satu transaksi `neverSent` dari antrean offline bila memang belum pernah
 * dikirim ke server. Mengembalikan `false` bila entri sudah tidak ada atau sudah/mungkin
 * pernah dikirim (wajib lewat pembatalan server).
 */
export function cancelQueuedTransaction(
  userId: string,
  clientId: string,
  storage: QueueStorage | null = browserStorage()
): boolean {
  if (!storage) return false;
  const existing = readSingleItem(storage, userId, clientId);
  if (!existing || !existing.neverSent || existing.status === "cancelled") {
    return false;
  }
  storage.removeItem(itemKey(userId, clientId));
  notifyQueueChanged();
  return true;
}

export type CancelExpenseOutcome =
  | { outcome: "removed_from_queue" }
  | { outcome: "deleted_from_server" }
  | { outcome: "pending_cancel" }
  | { outcome: "failed"; error?: string };

/**
 * Membatalkan pengeluaran yang sempat masuk antrean offline:
 * - `neverSent: true` -> cukup hapus dari perangkat tanpa menyentuh server.
 * - Tanpa `neverSent` (pernah dikirim atau versi lama R5) -> tandai eksplisit `cancelled`,
 *   lalu batalkan di server. Bila server belum terjangkau, tetap `cancelled` (`pending_cancel`).
 * - Tidak ada di perangkat (sudah diurus tab lain) -> batalkan di server; bila server belum
 *   terjangkau, simpan `cancelled` agar dikirim ulang saat koneksi pulih.
 */
export async function cancelQueuedOrSavedTransaction(params: {
  userId: string;
  payload: QueuedTransactionInput;
  storage?: QueueStorage | null;
  cancelOnServer: CancelTransaction;
}): Promise<CancelExpenseOutcome> {
  const storage =
    params.storage === undefined ? browserStorage() : params.storage;
  const { userId, payload } = params;
  const key = itemKey(userId, payload.clientId);

  if (cancelQueuedTransaction(userId, payload.clientId, storage)) {
    return { outcome: "removed_from_queue" };
  }

  const existing = storage
    ? readSingleItem(storage, userId, payload.clientId)
    : null;
  const effectivePayload = existing?.payload ?? payload;
  const effectiveQueuedAt = existing?.queuedAt ?? Date.now();

  // Tulis status `cancelled` SEBELUM memanggil server (termasuk bila entri sudah keluar
  // dari antrean karena diurus tab lain/timer), sehingga bila tab ditutup di tengah request
  // pembatalannya tidak hilang dan tetap dikirim ulang saat aplikasi dibuka kembali.
  if (storage) {
    if (
      writeItem(storage, userId, {
        payload: effectivePayload,
        queuedAt: effectiveQueuedAt,
        status: "cancelled",
      })
    ) {
      notifyQueueChanged();
    }
  }

  let res: Awaited<ReturnType<CancelTransaction>>;
  try {
    res = await params.cancelOnServer(effectivePayload);
  } catch {
    res = { success: false, error: "Server tidak terjangkau.", retryable: true };
  }

  if (res.success) {
    if (storage && storage.getItem(key) !== null) {
      storage.removeItem(key);
      notifyQueueChanged();
    }
    return { outcome: "deleted_from_server" };
  }

  if (res.retryable) {
    if (storage) {
      const saved = writeItem(storage, userId, {
        payload: effectivePayload,
        queuedAt: effectiveQueuedAt,
        status: "cancelled",
      });
      if (saved) {
        notifyQueueChanged();
        return { outcome: "pending_cancel" };
      }
    }
    return { outcome: "failed" };
  }

  // Penolakan permanen server (misal bulan sudah ditutup): hapus status `cancelled` agar
  // tidak dicoba ulang terus-menerus.
  if (storage && storage.getItem(key) !== null) {
    storage.removeItem(key);
    notifyQueueChanged();
  }
  return { outcome: "failed", error: res.error };
}

async function processPendingCancel(
  storage: QueueStorage,
  userId: string,
  item: QueuedTransaction,
  cancel: CancelTransaction,
  result: FlushResult
): Promise<boolean> {
  const key = itemKey(userId, item.payload.clientId);
  let cancelResponse: Awaited<ReturnType<CancelTransaction>>;
  try {
    cancelResponse = await cancel(item.payload);
  } catch {
    result.interrupted = true;
    return false;
  }

  // Tab lain mungkin sudah menuntaskan pembatalan yang sama saat request ini menunggu.
  if (readSingleItem(storage, userId, item.payload.clientId) === null) {
    return true;
  }

  if (!cancelResponse.success && cancelResponse.retryable) {
    result.interrupted = true;
    return false;
  }

  storage.removeItem(key);
  if (cancelResponse.success) {
    result.cancelled++;
  } else {
    result.cancelFailed++;
    if (cancelResponse.error) {
      result.cancelFailureReasons.push(cancelResponse.error);
    }
  }
  return true;
}

/**
 * Mengirim antrean berurutan (termasuk pembatalan `status: "cancelled"`). Berhenti saat
 * gagal sementara (sisanya tetap menunggu), tetapi lanjut ke transaksi berikutnya bila
 * satu transaksi ditolak server.
 */
export async function flushQueue(
  userId: string,
  send: SendTransaction,
  options: {
    includeFailed?: boolean;
    storage?: QueueStorage | null;
    cancel?: CancelTransaction;
  } = {}
): Promise<FlushResult> {
  const storage =
    options.storage === undefined ? browserStorage() : options.storage;
  const result: FlushResult = {
    sent: 0,
    failed: 0,
    cancelled: 0,
    cancelFailed: 0,
    cancelFailureReasons: [],
    interrupted: false,
    relocatedMonths: [],
  };
  if (!storage) return result;

  for (const item of readQueue(userId, storage)) {
    if (item.invalid) continue;

    const current = readSingleItem(storage, userId, item.payload.clientId);
    // Bisa sudah diurus tab lain atau dihapus pengguna (neverSent) saat item sebelumnya dikirim.
    if (!current) continue;

    if (current.status === "cancelled") {
      if (!options.cancel) continue;
      const shouldContinue = await processPendingCancel(
        storage,
        userId,
        current,
        options.cancel,
        result
      );
      if (!shouldContinue) break;
      continue;
    }

    if (current.status === "failed" && !options.includeFailed) continue;

    const key = itemKey(userId, current.payload.clientId);

    // Hapus penanda `neverSent` SEBELUM request berangkat, sehingga tab yang ditutup di
    // tengah jalan tidak meninggalkan catatan yang mengaku belum pernah dikirim.
    if (current.neverSent) {
      writeItem(storage, userId, {
        payload: current.payload,
        queuedAt: current.queuedAt,
        status: current.status,
        error: current.error,
      });
    }

    let response: Awaited<ReturnType<SendTransaction>>;
    try {
      response = await send(current.payload);
    } catch {
      result.interrupted = true;
      break;
    }

    // Baca ulang status terbaru:
    // - Tidak ada -> tab lain sudah mengurusnya (B1: JANGAN kirim pembatalan).
    // - `cancelled` -> pengguna menekan Batal saat request sedang dikirim; jangan pernah
    //   menimpa kembali menjadi `pending` atau `failed`, proses pembatalannya ke server.
    const latest = readSingleItem(storage, userId, current.payload.clientId);
    if (!latest) continue;

    if (latest.status === "cancelled") {
      if (!options.cancel) continue;
      const shouldContinue = await processPendingCancel(
        storage,
        userId,
        latest,
        options.cancel,
        result
      );
      if (!shouldContinue) break;
      continue;
    }

    if (!response.success && response.retryable) {
      // Yang sebelumnya ditolak kembali `pending` agar ikut pengiriman otomatis.
      writeItem(storage, userId, {
        payload: latest.payload,
        queuedAt: latest.queuedAt,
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
        payload: latest.payload,
        queuedAt: latest.queuedAt,
        status: "failed",
        error: response.error,
      });
      result.failed++;
    }
  }

  notifyQueueChanged();
  return result;
}
