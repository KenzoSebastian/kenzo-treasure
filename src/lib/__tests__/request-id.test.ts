import { describe, expect, it } from "bun:test";
import { stripLiabilityRefTags } from "@/lib/category-transaction-tx";
import { createRequestIdKeeper } from "@/lib/request-id";

const UUID_V4_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

describe("createRequestIdKeeper", () => {
  it("mengembalikan ID yang sama selama isiannya sama", () => {
    let seq = 0;
    const keeper = createRequestIdKeeper(() => `id-${++seq}`);

    const first = keeper.idFor("kopi|20000");
    const retry = keeper.idFor("kopi|20000");

    expect(first).toBe("id-1");
    expect(retry).toBe("id-1");
    expect(seq).toBe(1);
  });

  it("membuat ID baru saat isian berubah", () => {
    let seq = 0;
    const keeper = createRequestIdKeeper(() => `id-${++seq}`);

    const first = keeper.idFor("kopi|20000");
    const changed = keeper.idFor("kopi|25000");
    const reverted = keeper.idFor("kopi|20000");

    expect(first).toBe("id-1");
    expect(changed).toBe("id-2");
    expect(reverted).toBe("id-3");
  });

  it("membuat ID baru setelah confirm() walau isiannya sama", () => {
    let seq = 0;
    const keeper = createRequestIdKeeper(() => `id-${++seq}`);

    const first = keeper.idFor("kopi|20000");
    keeper.confirm();
    const second = keeper.idFor("kopi|20000");

    expect(first).toBe("id-1");
    expect(second).toBe("id-2");
  });

  it("menangani isian string kosong secara konsisten", () => {
    let seq = 0;
    const keeper = createRequestIdKeeper(() => `id-${++seq}`);

    expect(keeper.idFor("")).toBe("id-1");
    expect(keeper.idFor("")).toBe("id-1");
    keeper.confirm();
    expect(keeper.idFor("")).toBe("id-2");
  });

  it("memakai pembuat UUID v4 bawaan yang tetap jalan tanpa crypto.randomUUID", () => {
    const originalRandomUUID = crypto.randomUUID;
    Object.defineProperty(crypto, "randomUUID", {
      value: undefined,
      configurable: true,
    });
    try {
      const keeper = createRequestIdKeeper();
      const id = keeper.idFor("setor|100000");
      expect(id).toMatch(UUID_V4_PATTERN);
      expect(keeper.idFor("setor|100000")).toBe(id);
    } finally {
      Object.defineProperty(crypto, "randomUUID", {
        value: originalRandomUUID,
        configurable: true,
      });
    }
  });

  it("stripLiabilityRefTags menghapus tag bersarang hingga tuntas", () => {
    const nested =
      "Kopi [ref:liab[ref:liability:x]ility:11111111-1111-4111-8111-111111111111]";
    expect(stripLiabilityRefTags(nested)).toBe("Kopi");
  });
});
