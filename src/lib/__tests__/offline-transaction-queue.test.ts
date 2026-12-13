import { describe, expect, it } from "bun:test";
import {
  cancelQueuedOrSavedTransaction,
  cancelQueuedTransaction,
  createClientTransactionId,
  describeRelocatedTransactions,
  enqueueTransaction,
  flushQueue,
  readQueue,
  removeQueuedTransactions,
  type QueuedTransactionInput,
} from "@/lib/offline-transaction-queue";

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    key: (index: number) => [...map.keys()][index] ?? null,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
  };
}

const transaction = (description: string): QueuedTransactionInput => ({
  clientId: createClientTransactionId(),
  categoryId: "3f2b8c1e-4a5d-4e6f-8a9b-0c1d2e3f4a5b",
  amount: 25_000,
  date: "2026-12-11",
  description,
  method: "qris",
});

describe("offline-transaction-queue", () => {
  it("memisahkan antrean tiap akun", () => {
    const storage = memoryStorage();
    enqueueTransaction("user-a", transaction("Kopi"), storage);
    expect(readQueue("user-a", storage)).toHaveLength(1);
    expect(readQueue("user-b", storage)).toHaveLength(0);
  });

  it("menampilkan catatan di atas batas nominal sebagai gagal permanen, tidak pernah dikirim (audit No 20)", async () => {
    const storage = memoryStorage();
    const tooBig = { ...transaction("Rumah"), amount: 3_000_000_000 };
    // Catatan lama yang tersimpan sebelum batas nominal berlaku (status masih `pending`).
    storage.setItem(
      `kenzo:offline-tx:user-a:${tooBig.clientId}`,
      JSON.stringify({ payload: tooBig, queuedAt: 1, status: "pending" })
    );
    enqueueTransaction("user-a", transaction("Kopi"), storage);

    const [invalid] = readQueue("user-a", storage).filter((item) => item.invalid);
    expect(invalid).toMatchObject({
      status: "failed",
      error: "Nominal maksimal Rp 2 miliar",
      invalid: true,
      payload: { clientId: tooBig.clientId, amount: 3_000_000_000, description: "Rumah" },
    });

    const sent: string[] = [];
    const accept = async (payload: QueuedTransactionInput) => {
      sent.push(payload.description);
      return { success: true as const };
    };
    expect((await flushQueue("user-a", accept, { storage })).sent).toBe(1);
    expect(
      (await flushQueue("user-a", accept, { storage, includeFailed: true })).sent
    ).toBe(0);
    expect(sent).toEqual(["Kopi"]);

    removeQueuedTransactions("user-a", [tooBig.clientId], storage);
    expect(readQueue("user-a", storage)).toHaveLength(0);
    expect(storage.length).toBe(0);
  });

  it("tetap melewati catatan rusak yang bukan objek atau tanpa clientId", () => {
    const storage = memoryStorage();
    storage.setItem("kenzo:offline-tx:user-a:rusak-1", "not json");
    storage.setItem("kenzo:offline-tx:user-a:rusak-2", JSON.stringify("teks"));
    storage.setItem(
      "kenzo:offline-tx:user-a:rusak-3",
      JSON.stringify({ payload: { amount: 3_000_000_000 }, queuedAt: 1 })
    );
    expect(readQueue("user-a", storage)).toHaveLength(0);
  });

  it("melaporkan kegagalan bila penyimpanan penuh atau tidak tersedia", () => {
    const full = {
      ...memoryStorage(),
      length: 0,
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
    };
    expect(enqueueTransaction("user-a", transaction("Kopi"), full)).toBe(false);
    expect(enqueueTransaction("user-a", transaction("Kopi"), null)).toBe(false);
  });

  it("menghapus yang terkirim dan menyimpan yang ditolak beserta alasannya", async () => {
    const storage = memoryStorage();
    enqueueTransaction("user-a", transaction("Kopi"), storage);
    enqueueTransaction("user-a", transaction("Ditolak"), storage);

    const result = await flushQueue(
      "user-a",
      async (payload) =>
        payload.description === "Ditolak"
          ? { success: false, error: "Bulan ditutup" }
          : { success: true },
      { storage }
    );

    expect(result).toEqual({
      sent: 1,
      failed: 1,
      interrupted: false,
      relocatedMonths: [],
    });
    const [rejected] = readQueue("user-a", storage);
    expect(rejected).toMatchObject({ status: "failed", error: "Bulan ditutup" });

    // Pengiriman otomatis melewati yang ditolak; "Kirim ulang" mengikutsertakannya.
    const accept = async () => ({ success: true }) as const;
    expect((await flushQueue("user-a", accept, { storage })).sent).toBe(0);
    expect(
      (await flushQueue("user-a", accept, { storage, includeFailed: true })).sent
    ).toBe(1);
    expect(readQueue("user-a", storage)).toHaveLength(0);
  });

  it("mempertahankan antrean dan ID yang sama saat koneksi putus di tengah pengiriman", async () => {
    const storage = memoryStorage();
    const payload = transaction("Kopi");
    enqueueTransaction("user-a", payload, storage);

    const result = await flushQueue(
      "user-a",
      async () => {
        throw new TypeError("Failed to fetch");
      },
      { storage }
    );

    expect(result.interrupted).toBe(true);
    const [item] = readQueue("user-a", storage);
    expect(item.status).toBe("pending");
    expect(item.payload.clientId).toBe(payload.clientId);
  });

  it("tidak menandai ditolak saat sesi atau database belum terjangkau", async () => {
    const storage = memoryStorage();
    enqueueTransaction("user-a", transaction("Kopi"), storage);
    const reject = async () =>
      ({ success: false, error: "Bulan ditutup" }) as const;
    const unavailable = async () =>
      ({
        success: false,
        error: "Pengguna tidak terautentikasi.",
        retryable: true,
      }) as const;

    expect(await flushQueue("user-a", unavailable, { storage })).toEqual({
      sent: 0,
      failed: 0,
      interrupted: true,
      relocatedMonths: [],
    });
    expect(readQueue("user-a", storage)[0].status).toBe("pending");

    await flushQueue("user-a", reject, { storage });
    await flushQueue("user-a", unavailable, { storage, includeFailed: true });
    expect(readQueue("user-a", storage)[0]).toMatchObject({
      status: "pending",
      error: undefined,
    });
  });

  it("hanya mengirim antrean akun yang diminta; antrean akun lain tetap menunggu (audit No 45)", async () => {
    const storage = memoryStorage();
    enqueueTransaction("user-a", transaction("Kopi A"), storage);
    enqueueTransaction("user-b", transaction("Kopi B"), storage);
    const sent: string[] = [];

    await flushQueue(
      "user-a",
      async (payload) => {
        sent.push(payload.description);
        return { success: true };
      },
      { storage }
    );

    expect(sent).toEqual(["Kopi A"]);
    expect(readQueue("user-b", storage)).toMatchObject([
      { status: "pending", payload: { description: "Kopi B" } },
    ]);
  });

  it("mengumpulkan bulan tujuan transaksi yang dipindah server ke siklus lain (audit U4)", async () => {
    const storage = memoryStorage();
    enqueueTransaction("user-a", transaction("Kopi"), storage);
    enqueueTransaction("user-a", transaction("Roti"), storage);

    const result = await flushQueue(
      "user-a",
      async (payload) =>
        payload.description === "Kopi"
          ? { success: true, data: { relocatedToMonth: "Februari 2026" } }
          : { success: true, data: {} },
      { storage }
    );

    expect(result).toMatchObject({ sent: 2, relocatedMonths: ["Februari 2026"] });
    expect(describeRelocatedTransactions(result.relocatedMonths)).toBe(
      "1 transaksi dicatat di bulan Februari 2026 sesuai tanggalnya."
    );
    expect(
      describeRelocatedTransactions(["Februari 2026", "Februari 2026", "Maret 2026"])
    ).toBe("3 transaksi dicatat di bulan Februari 2026, Maret 2026 sesuai tanggalnya.");
    expect(describeRelocatedTransactions([])).toBeUndefined();
  });

  it("melewati entri rusak dan menghapus hanya ID yang diminta", () => {
    const storage = memoryStorage();
    const first = transaction("Satu");
    enqueueTransaction("user-a", first, storage);
    enqueueTransaction("user-a", transaction("Dua"), storage);
    storage.setItem("kenzo:offline-tx:user-a:rusak", "{bukan json");

    removeQueuedTransactions("user-a", [first.clientId], storage);
    expect(
      readQueue("user-a", storage).map((item) => item.payload.description)
    ).toEqual(["Dua"]);
  });

  it("membuat UUID v4 walau crypto.randomUUID tidak tersedia (akses lewat IP LAN)", () => {
    const original = crypto.randomUUID;
    Object.defineProperty(crypto, "randomUUID", {
      value: undefined,
      configurable: true,
    });
    try {
      expect(createClientTransactionId()).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
      );
    } finally {
      Object.defineProperty(crypto, "randomUUID", {
        value: original,
        configurable: true,
      });
    }
  });

  it("membatalkan transaksi di antrean sebelum terkirim tanpa menyentuh server (audit No 13)", async () => {
    const storage = memoryStorage();
    const itemA = transaction("Bakso");
    const itemB = transaction("Teh");
    enqueueTransaction("user-a", itemA, storage);
    enqueueTransaction("user-b", itemB, storage);

    expect(cancelQueuedTransaction("user-b", itemA.clientId, storage)).toBe(false);

    let deleteCalls = 0;
    const outcome = await cancelQueuedOrSavedTransaction({
      userId: "user-a",
      clientId: itemA.clientId,
      storage,
      deleteSaved: async () => {
        deleteCalls++;
        return { success: true };
      },
    });

    expect(outcome).toEqual({ outcome: "removed_from_queue" });
    expect(deleteCalls).toBe(0);
    expect(readQueue("user-a", storage)).toHaveLength(0);
    expect(readQueue("user-b", storage)).toHaveLength(1);
  });

  it("menghapus transaksi di server lewat jalur Batal bila antrean sudah terlanjur terkirim", async () => {
    const storage = memoryStorage();
    const item = transaction("Kopi");
    enqueueTransaction("user-a", item, storage);
    await flushQueue("user-a", async () => ({ success: true }), { storage });

    const deletedIds: string[] = [];
    const ok = await cancelQueuedOrSavedTransaction({
      userId: "user-a",
      clientId: item.clientId,
      storage,
      deleteSaved: async (id) => {
        deletedIds.push(id);
        return { success: true };
      },
    });
    expect(ok).toEqual({ outcome: "deleted_from_server" });
    expect(deletedIds).toEqual([item.clientId]);

    const rejected = await cancelQueuedOrSavedTransaction({
      userId: "user-a",
      clientId: item.clientId,
      storage,
      deleteSaved: async () => ({ success: false, error: "Bulan sudah ditutup" }),
    });
    expect(rejected).toEqual({ outcome: "failed", error: "Bulan sudah ditutup" });

    const crashed = await cancelQueuedOrSavedTransaction({
      userId: "user-a",
      clientId: item.clientId,
      storage,
      deleteSaved: async () => {
        throw new Error("network");
      },
    });
    expect(crashed).toEqual({ outcome: "failed" });
  });

  it("membatalkan di server bila pengguna menekan Batal saat pengiriman antrean sedang berjalan", async () => {
    const storage = memoryStorage();
    const item = transaction("Parkir");
    enqueueTransaction("user-a", item, storage);

    const cancelledInFlight: string[] = [];
    const flushRes = await flushQueue(
      "user-a",
      async (payload) => {
        // Pengguna menekan Batal sebelum respons server kembali.
        expect(cancelQueuedTransaction("user-a", payload.clientId, storage)).toBe(
          true
        );
        return { success: true };
      },
      {
        storage,
        onCancelInFlight: async (payload) => {
          cancelledInFlight.push(payload.clientId);
        },
      }
    );

    expect(flushRes.sent).toBe(0);
    expect(cancelledInFlight).toEqual([item.clientId]);
    expect(readQueue("user-a", storage)).toHaveLength(0);
  });

  it("melewati antrean berikutnya yang sudah dibatalkan pengguna saat item sebelumnya masih dikirim", async () => {
    const storage = memoryStorage();
    const first = transaction("Satu");
    const second = transaction("Dua");
    enqueueTransaction("user-a", first, storage);
    enqueueTransaction("user-a", second, storage);

    const sent: string[] = [];
    const flushRes = await flushQueue(
      "user-a",
      async (payload) => {
        sent.push(payload.description);
        if (payload.clientId === first.clientId) {
          cancelQueuedTransaction("user-a", second.clientId, storage);
        }
        return { success: true };
      },
      { storage }
    );

    expect(sent).toEqual(["Satu"]);
    expect(flushRes.sent).toBe(1);
    expect(readQueue("user-a", storage)).toHaveLength(0);
  });
});
