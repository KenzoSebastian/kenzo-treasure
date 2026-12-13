import { describe, expect, it } from "bun:test";
import { isConnectionError, isUniqueViolation } from "@/lib/connection-error";

describe("isConnectionError", () => {
  it("mengenali kegagalan koneksi yang dibungkus Drizzle", () => {
    const cause = Object.assign(new Error("getaddrinfo"), { code: "ENOTFOUND" });
    expect(isConnectionError(new Error("Failed query", { cause }))).toBe(true);
  });

  it("tidak menganggap penolakan data sebagai kegagalan koneksi", () => {
    const cause = Object.assign(new Error("duplicate key"), { code: "23505" });
    expect(isConnectionError(new Error("Failed query", { cause }))).toBe(false);
    expect(isConnectionError("ENOTFOUND")).toBe(false);
  });
});

describe("isUniqueViolation", () => {
  it("mengenali constraint unik yang dibungkus Drizzle (audit No 49)", () => {
    const cause = Object.assign(new Error("duplicate key value"), { code: "23505" });
    expect(isUniqueViolation(new Error("Failed query", { cause }))).toBe(true);
  });

  it("tidak menganggap error lain sebagai data ganda", () => {
    const deadlock = Object.assign(new Error("deadlock detected"), { code: "40P01" });
    expect(isUniqueViolation(new Error("Failed query", { cause: deadlock }))).toBe(false);
    expect(isUniqueViolation(new Error("tanpa kode"))).toBe(false);
    expect(isUniqueViolation("23505")).toBe(false);
  });
});
