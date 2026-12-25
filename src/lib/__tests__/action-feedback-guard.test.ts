import { describe, expect, it } from "bun:test";
import { Glob } from "bun";

/**
 * Berkas yang memang butuh `router.refresh()` beserta jumlahnya (PLANTOASTLOADING F5).
 * Aksi simpan yang sukses tidak termasuk: `revalidateDashboardRoutes()` sudah memperbarui
 * halaman di respons yang sama, sehingga refresh tambahan membaca database dua kali.
 */
const ALLOWED_REFRESH: Record<string, number> = {
  "app/(auth)/login/page.tsx": 1,
  "app/(auth)/register/page.tsx": 1,
  "components/layout/AppHeader.tsx": 1,
  "components/layout/DashboardErrorBoundary.tsx": 1,
  "components/features/months/CreateMonthDialog.tsx": 1,
  "components/features/onboarding/use-onboarding-wizard.ts": 2,
  // Hanya saat Undo gagal: menarik lagi baris yang sempat ditampilkan.
  "components/features/transactions/TransactionSubList.tsx": 1,
  "hooks/use-auth-sync.ts": 1,
  "hooks/use-offline-sync.ts": 3,
};

const srcDir = new URL("../../", import.meta.url).pathname;

/** Kode tanpa komentar, supaya penjelasan yang menyebut nama fungsi tidak ikut terhitung. */
async function readSources(): Promise<Array<{ path: string; code: string }>> {
  const files = await Array.fromAsync(new Glob("**/*.{ts,tsx}").scan(srcDir));
  return Promise.all(
    files
      .filter((path) => !path.includes("__tests__"))
      .map(async (path) => ({
        path,
        code: (await Bun.file(srcDir + path).text())
          .replace(/\/\*[\s\S]*?\*\//g, "")
          .replace(/^\s*\/\/.*$/gm, ""),
      }))
  );
}

describe("status aksi & refresh halaman", () => {
  it("`router.refresh()` hanya ada di berkas yang membutuhkannya", async () => {
    const found = Object.fromEntries(
      (await readSources())
        .map(({ path, code }) => [path, code.split("router.refresh()").length - 1] as const)
        .filter(([, count]) => count > 0)
    );
    expect(found).toEqual(ALLOWED_REFRESH);
  });

  it("`toast.loading` hanya dipanggil helper yang menjamin spinner berhenti", async () => {
    const callers = (await readSources())
      .filter(({ code }) => code.includes("toast.loading("))
      .map(({ path }) => path);
    expect(callers).toEqual(["lib/action-toast.ts"]);
  });
});
