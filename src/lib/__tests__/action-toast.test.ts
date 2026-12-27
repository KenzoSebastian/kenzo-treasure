import { afterAll, beforeAll, beforeEach, describe, expect, it, spyOn } from "bun:test";
import { toast } from "sonner";
import {
  CONNECTION_LOST_ERROR,
  CONNECTION_LOST_RETRY_ERROR,
  createActionToast,
  runWithActionToast,
} from "@/lib/action-toast";
import type { ActionResponse } from "@/types";

type VisibleToast = {
  id: string;
  type?: string;
  title?: string;
  description?: string;
  duration?: number;
  action?: { label: string; onClick: (event: never) => void };
  icon?: unknown;
};

const visible = () => toast.getToasts() as unknown as VisibleToast[];
const only = () => {
  expect(visible()).toHaveLength(1);
  return visible()[0];
};

const originalRaf = globalThis.requestAnimationFrame;
const originalCancelRaf = globalThis.cancelAnimationFrame;
let errorSpy: ReturnType<typeof spyOn>;

beforeAll(() => {
  // `toast.dismiss` memakai requestAnimationFrame, yang tidak ada di Bun.
  globalThis.requestAnimationFrame = ((cb: FrameRequestCallback) =>
    setTimeout(() => cb(0), 0)) as unknown as typeof requestAnimationFrame;
  globalThis.cancelAnimationFrame = ((id: number) =>
    clearTimeout(id)) as typeof cancelAnimationFrame;
  errorSpy = spyOn(console, "error").mockImplementation(() => {});
});

afterAll(() => {
  globalThis.requestAnimationFrame = originalRaf;
  globalThis.cancelAnimationFrame = originalCancelRaf;
  errorSpy.mockRestore();
});

beforeEach(() => {
  toast.dismiss();
});

/** Aksi yang jawabannya ditahan sampai test melepasnya. */
function deferredAction<T>() {
  let resolve!: (value: ActionResponse<T>) => void;
  const promise = new Promise<ActionResponse<T>>((r) => (resolve = r));
  return { run: () => promise, resolve };
}

describe("runWithActionToast", () => {
  it("menampilkan loading selama menunggu, lalu toast yang sama berubah jadi sukses", async () => {
    const action = deferredAction<{ name: string }>();
    const pending = runWithActionToast({
      loading: "Menyimpan…",
      loadingDescription: "Kopi",
      run: action.run,
      success: (data) => ({ type: "success", title: `${data.name} tersimpan` }),
      failure: "Belum tersimpan",
    });

    const loadingToast = only();
    expect(loadingToast).toMatchObject({
      type: "loading",
      title: "Menyimpan…",
      description: "Kopi",
      duration: Infinity,
    });

    action.resolve({ success: true, data: { name: "Kopi" } });
    expect(await pending).toEqual({ success: true, data: { name: "Kopi" } });

    const result = only();
    expect(result.id).toBe(loadingToast.id);
    expect(result).toMatchObject({ type: "success", title: "Kopi tersimpan" });
  });

  it("tidak mewariskan keterangan dan durasi tanpa batas dari toast loading", async () => {
    await runWithActionToast({
      loading: "Menyimpan…",
      loadingDescription: "keterangan loading",
      run: async () => ({ success: true, data: null }),
      success: () => ({ type: "success", title: "Tersimpan" }),
      failure: "Belum tersimpan",
    });

    expect(only().description).toBeUndefined();
    expect(only().duration).toBeUndefined();
  });

  it("langsung ke hasil tanpa loading bila `loading` null", async () => {
    const action = deferredAction<null>();
    const pending = runWithActionToast({
      loading: null,
      run: action.run,
      success: () => ({ type: "info", title: "Tersimpan di perangkat" }),
      failure: "Belum tersimpan",
    });
    expect(visible()).toHaveLength(0);
    action.resolve({ success: true, data: null });
    await pending;
    expect(only().title).toBe("Tersimpan di perangkat");
  });

  it("gagal dengan judul singkat bila rinciannya sudah ada di form", async () => {
    const res = await runWithActionToast({
      loading: "Menyimpan…",
      run: async () => ({ success: false, error: "Nama sudah dipakai" }),
      success: () => ({ type: "success", title: "Tersimpan" }),
      failure: "Pos belum tersimpan",
    });

    expect(res).toEqual({ success: false, error: "Nama sudah dipakai" });
    expect(only()).toMatchObject({ type: "error", title: "Pos belum tersimpan" });
    expect(only().description).toBeUndefined();
  });

  it("menutup toast tanpa pesan bila `failure` mengembalikan null", async () => {
    await runWithActionToast({
      loading: "Menghapus…",
      run: async () => ({ success: false, error: "Butuh konfirmasi" }),
      success: () => ({ type: "success", title: "Terhapus" }),
      failure: () => null,
    });
    expect(visible()).toHaveLength(0);
  });

  it("koneksi putus: tidak melempar, spinner berhenti, dan pengguna diminta mengecek dulu", async () => {
    const res = await runWithActionToast({
      loading: "Menyimpan…",
      run: () => Promise.reject(new TypeError("Load failed")),
      success: () => ({ type: "success", title: "Tersimpan" }),
      failure: "Belum tersimpan",
    });

    expect(res).toEqual({ success: false, error: CONNECTION_LOST_ERROR });
    expect(only()).toMatchObject({
      type: "error",
      title: "Koneksi terputus",
      duration: 10_000,
      action: { label: "Muat ulang" },
    });
  });

  it("koneksi putus pada aksi yang aman diulang: cukup diminta mencoba lagi", async () => {
    const res = await runWithActionToast({
      loading: "Memeriksa akun…",
      run: () => Promise.reject(new TypeError("Load failed")),
      success: () => ({ type: "success", title: "Berhasil masuk" }),
      failure: "Belum berhasil masuk",
      isSafeToRetry: true,
    });

    expect(res).toEqual({ success: false, error: CONNECTION_LOST_RETRY_ERROR });
    expect(only()).toMatchObject({ type: "error", title: "Koneksi terputus" });
    expect(only().action).toBeUndefined();
  });

  it("spinner tetap berhenti dan hasil aksi tetap benar bila penyusun pesan melempar error", async () => {
    const res = await runWithActionToast({
      loading: "Menyimpan…",
      run: async () => ({ success: true, data: 7 }),
      success: () => {
        throw new Error("bug di pesan");
      },
      failure: "Belum tersimpan",
    });
    expect(res).toEqual({ success: true, data: 7 });
    expect(visible()).toHaveLength(0);
  });

  it("dua aksi bersamaan tidak saling menukar hasil walau selesai terbalik", async () => {
    const first = deferredAction<null>();
    const second = deferredAction<null>();
    const start = (name: string, run: () => Promise<ActionResponse<null>>) =>
      runWithActionToast({
        loading: `Menyimpan ${name}…`,
        run,
        success: () => ({ type: "success", title: `${name} tersimpan` }),
        failure: `${name} belum tersimpan`,
      });
    const a = start("A", first.run);
    const b = start("B", second.run);

    second.resolve({ success: true, data: null });
    await b;
    expect(visible().map((t) => t.title).sort()).toEqual([
      "B tersimpan",
      "Menyimpan A…",
    ]);

    first.resolve({ success: false, error: "ditolak" });
    await a;
    expect(visible().map((t) => t.title).sort()).toEqual([
      "A belum tersimpan",
      "B tersimpan",
    ]);
  });

  it("menampilkan toast info jujur saat jawaban sukses bertanda isReplay tanpa memanggil builder sukses", async () => {
    let successCalled = false;
    const res = await runWithActionToast({
      loading: "Menyimpan…",
      loadingDescription: "Setor Rp100.000",
      run: async () => ({
        success: true,
        data: { balance: 100_000 },
        isReplay: true,
      }),
      success: () => {
        successCalled = true;
        return { type: "success", title: "Dana dipindahkan" };
      },
      failure: "Gagal",
    });

    expect(res).toEqual({
      success: true,
      data: { balance: 100_000 },
      isReplay: true,
    });
    expect(successCalled).toBe(false);
    expect(only()).toMatchObject({
      type: "info",
      title: "Sudah tercatat sebelumnya",
      description:
        "Kiriman sebelumnya ternyata sudah masuk, jadi tidak dicatat dua kali.",
    });
    expect(only().duration).toBeUndefined();
    expect(only().action).toBeUndefined();
  });
});

describe("createActionToast: hanya satu tawaran Batal/Undo", () => {
  const undo = (title: string, onClick = () => {}) =>
    ({
      type: "success",
      title,
      isUndo: true,
      action: { label: "Batal", onClick },
    }) as const;
  const press = (target: VisibleToast) => {
    let isDefaultPrevented = false;
    target.action?.onClick({
      preventDefault: () => (isDefaultPrevented = true),
    } as never);
    return isDefaultPrevented;
  };

  it("hasil baru menutup tawaran Batal yang lama", () => {
    createActionToast().settle(undo("A tersimpan"));
    createActionToast().settle(undo("B tersimpan"));
    expect(visible().map((t) => t.title)).toEqual(["B tersimpan"]);
  });

  it("tidak menutup toast lama yang pembatalannya sedang berjalan", () => {
    const a = createActionToast();
    a.settle(undo("A tersimpan"));
    a.loading("Membatalkan A…");
    expect(only().action).toBeUndefined();

    createActionToast().settle(undo("B tersimpan"));
    expect(visible().map((t) => t.title).sort()).toEqual([
      "B tersimpan",
      "Membatalkan A…",
    ]);
  });

  it("tombol Batal yang sudah digantikan tidak lagi membatalkan apa pun", () => {
    const pressed: string[] = [];
    createActionToast().settle(undo("A tersimpan", () => pressed.push("A")));
    const staleA = only();
    createActionToast().settle(undo("B tersimpan", () => pressed.push("B")));

    expect(press(staleA)).toBe(true);
    expect(pressed).toEqual([]);
    press(only());
    expect(pressed).toEqual(["B"]);
  });

  it("ketukan ganda hanya membatalkan sekali dan toast statusnya tidak tertutup", () => {
    let count = 0;
    const a = createActionToast();
    a.settle(
      undo("A tersimpan", () => {
        count++;
        a.loading("Membatalkan A…");
      })
    );
    const button = only();
    expect(press(button)).toBe(true);
    expect(press(button)).toBe(true);
    expect(count).toBe(1);
    expect(only().title).toBe("Membatalkan A…");
  });

  it("hasil biasa tidak menutup tawaran Batal milik aksi lain", () => {
    createActionToast().settle(undo("A tersimpan"));
    createActionToast().settle({ type: "success", title: "Target diperbarui" });
    expect(visible()).toHaveLength(2);
  });
});
