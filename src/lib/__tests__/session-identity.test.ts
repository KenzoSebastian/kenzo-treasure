import { describe, expect, it } from "bun:test";
import { matchSessionUserId } from "@/lib/queries/months";

describe("matchSessionUserId", () => {
  it("menolak userId milik orang lain dan permintaan tanpa sesi", () => {
    expect(matchSessionUserId("user-a", "user-b")).toBeNull();
    expect(matchSessionUserId(null, "user-a")).toBeNull();
    expect(matchSessionUserId(null)).toBeNull();
  });

  it("selalu mengembalikan pemilik sesi", () => {
    expect(matchSessionUserId("user-a")).toBe("user-a");
    expect(matchSessionUserId("user-a", "user-a")).toBe("user-a");
  });
});
