import { describe, expect, it } from "bun:test";
import { isConnectionError } from "@/lib/connection-error";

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
