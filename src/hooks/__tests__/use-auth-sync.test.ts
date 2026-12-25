import { describe, expect, it } from "bun:test";
import {
  VISIBILITY_REFRESH_THRESHOLD_MS,
  createLogoutMessage,
  getTabId,
  isForeignLogoutMessage,
  shouldRefreshOnVisible,
} from "@/hooks/use-auth-sync";

describe("isForeignLogoutMessage", () => {
  it("menerima pesan logout dari tab lain", () => {
    expect(isForeignLogoutMessage(createLogoutMessage("tab-b"), "tab-a")).toBe(true);
  });

  it("mengabaikan pesan dari tab sendiri", () => {
    expect(isForeignLogoutMessage(createLogoutMessage("tab-a"), "tab-a")).toBe(false);
  });

  it("mengabaikan pesan asing atau rusak di channel yang sama", () => {
    for (const data of [
      null,
      undefined,
      "logout",
      42,
      [],
      {},
      { type: "login", tabId: "tab-b" },
      { type: "logout" },
      { type: "logout", tabId: "" },
      { type: "logout", tabId: 7 },
    ]) {
      expect(isForeignLogoutMessage(data, "tab-a")).toBe(false);
    }
  });
});

describe("shouldRefreshOnVisible", () => {
  it("tidak refresh bila tab tidak tercatat tersembunyi", () => {
    expect(shouldRefreshOnVisible(null, 1_000_000)).toBe(false);
  });

  it("tidak refresh untuk pindah aplikasi sebentar", () => {
    expect(shouldRefreshOnVisible(0, VISIBILITY_REFRESH_THRESHOLD_MS - 1)).toBe(false);
  });

  it("refresh tepat di ambang dan setelahnya", () => {
    expect(shouldRefreshOnVisible(0, VISIBILITY_REFRESH_THRESHOLD_MS)).toBe(true);
    expect(shouldRefreshOnVisible(0, VISIBILITY_REFRESH_THRESHOLD_MS * 10)).toBe(true);
  });

  it("memakai ambang kustom bila diberikan", () => {
    expect(shouldRefreshOnVisible(100, 150, 50)).toBe(true);
    expect(shouldRefreshOnVisible(100, 149, 50)).toBe(false);
  });
});

describe("getTabId", () => {
  it("stabil selama satu pemuatan halaman dan tidak kosong", () => {
    const id = getTabId();
    expect(id.length).toBeGreaterThan(0);
    expect(getTabId()).toBe(id);
  });
});
