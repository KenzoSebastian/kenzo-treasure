import { describe, expect, it } from "bun:test";
import { escapeCsvCell } from "@/lib/csv";

describe("escapeCsvCell", () => {
  it("menetralkan teks yang akan dibaca spreadsheet sebagai rumus (audit No 51)", () => {
    expect(escapeCsvCell("=1+1")).toBe("'=1+1");
    expect(escapeCsvCell("+62812")).toBe("'+62812");
    expect(escapeCsvCell("-2+3+cmd|' /C calc'!A0")).toBe("'-2+3+cmd|' /C calc'!A0");
    expect(escapeCsvCell("@SUM(A1:A9)")).toBe("'@SUM(A1:A9)");
    expect(escapeCsvCell("\t=1+1")).toBe("'\t=1+1");
    expect(escapeCsvCell("\r=1+1")).toBe("\"'\r=1+1\"");
  });

  it("tetap membungkus sel berisi koma dan tanda kutip setelah diberi awalan", () => {
    expect(escapeCsvCell('=HYPERLINK("http://contoh.test","klik")')).toBe(
      '"\'=HYPERLINK(""http://contoh.test"",""klik"")"'
    );
  });

  it("tidak mengubah angka, termasuk nominal negatif", () => {
    expect(escapeCsvCell(-5000)).toBe("-5000");
    expect(escapeCsvCell(25000)).toBe("25000");
  });

  it("membiarkan teks biasa dan pengganti data kosong `-`", () => {
    expect(escapeCsvCell("Makan siang")).toBe("Makan siang");
    expect(escapeCsvCell("-")).toBe("-");
    expect(escapeCsvCell("2026-12-11")).toBe("2026-12-11");
    expect(escapeCsvCell(null)).toBe("");
    expect(escapeCsvCell(undefined)).toBe("");
  });

  it("membungkus koma, tanda kutip, dan baris baru sesuai RFC 4180", () => {
    expect(escapeCsvCell("Makan, siang")).toBe('"Makan, siang"');
    expect(escapeCsvCell('Kopi "susu"')).toBe('"Kopi ""susu"""');
    expect(escapeCsvCell("baris\nbaru")).toBe('"baris\nbaru"');
  });
});
