/// <reference types="bun-types" />
import { describe, expect, it } from "bun:test";
import { INDONESIAN_SHORT_MONTH_NAMES } from "../month-labels";
import { INDONESIAN_MONTH_NAMES } from "../month-generator";

describe("INDONESIAN_SHORT_MONTH_NAMES (audit No 64)", () => {
  it("memakai 'Agu' untuk Agustus, bukan 'Ags'", () => {
    expect(INDONESIAN_SHORT_MONTH_NAMES[7]).toBe("Agu");
    expect(INDONESIAN_SHORT_MONTH_NAMES as readonly string[]).not.toContain("Ags");
  });

  it("selaras dengan 3 huruf pertama nama bulan lengkap", () => {
    expect(INDONESIAN_SHORT_MONTH_NAMES).toHaveLength(12);
    expect([...INDONESIAN_SHORT_MONTH_NAMES] as string[]).toEqual(
      INDONESIAN_MONTH_NAMES.map((name) => name.slice(0, 3))
    );
  });
});
