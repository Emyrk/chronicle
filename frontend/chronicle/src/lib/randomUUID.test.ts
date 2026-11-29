import { afterEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "./randomUUID";

afterEach(() => vi.unstubAllGlobals());

describe("randomUUID", () => {
  it("uses the native UUID implementation when available", () => {
    const native = vi.fn(() => "native-uuid");
    const getRandomValues = vi.fn();
    vi.stubGlobal("crypto", { randomUUID: native, getRandomValues });
    expect(randomUUID()).toBe("native-uuid");
    expect(native).toHaveBeenCalledOnce();
    expect(getRandomValues).not.toHaveBeenCalled();
  });

  it("creates a padded version 4 UUID without randomUUID on HTTP origins", () => {
    const getRandomValues = vi.fn((bytes: Uint8Array) => {
      bytes.set(Array.from({ length: 16 }, (_, index) => index));
      return bytes;
    });
    vi.stubGlobal("crypto", { getRandomValues });
    expect(randomUUID()).toBe("00010203-0405-4607-8809-0a0b0c0d0e0f");
    expect(getRandomValues).toHaveBeenCalledOnce();
    expect(getRandomValues.mock.calls[0][0]).toHaveLength(16);
  });

  it("sets version and variant bits even when random bytes have all bits set", () => {
    vi.stubGlobal("crypto", { getRandomValues: (bytes: Uint8Array) => bytes.fill(255) });
    expect(randomUUID()).toBe("ffffffff-ffff-4fff-bfff-ffffffffffff");
  });

  it("requests fresh cryptographic randomness for each fallback ID", () => {
    let next = 0;
    const getRandomValues = vi.fn((bytes: Uint8Array) => bytes.fill(next++));
    vi.stubGlobal("crypto", { getRandomValues });
    expect(randomUUID()).not.toBe(randomUUID());
    expect(getRandomValues).toHaveBeenCalledTimes(2);
  });

  it("does not silently substitute weak randomness if crypto is unavailable", () => {
    vi.stubGlobal("crypto", {});
    expect(() => randomUUID()).toThrow();
  });
});
