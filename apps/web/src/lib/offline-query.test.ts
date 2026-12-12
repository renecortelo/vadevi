import { describe, expect, it, vi } from "vitest";

import { serverOrCopy, serverOrCopyStaleTime } from "./offline-query";
import { defaultStaleTime } from "./query-client";

/**
 * A Space screen with a copy on the device (P-04): the server's answer when
 * there is one, kept as the copy; the copy, said to be one, when there is not.
 */
const sources = (ask: () => Promise<string>) => ({
  ask: vi.fn(ask),
  copy: vi.fn(async () => "copy"),
  keep: vi.fn(async () => undefined),
});

describe("the server's answer or the device's copy", () => {
  it("answers from the server and keeps the answer as the copy", async () => {
    const screen = sources(async () => "server");
    const answer = await serverOrCopy(screen, new AbortController().signal, true);
    expect(answer).toEqual({ failed: false, fromCopy: false, value: "server" });
    expect(screen.keep).toHaveBeenCalledWith("server");
    expect(screen.copy).not.toHaveBeenCalled();
  });

  it("reads the copy without asking when there is no connection", async () => {
    const screen = sources(async () => "server");
    const answer = await serverOrCopy(screen, new AbortController().signal, false);
    expect(answer).toEqual({ failed: false, fromCopy: true, value: "copy" });
    expect(screen.ask).not.toHaveBeenCalled();
  });

  it("reads the copy without asking while the write that creates it is still queued (R-14)", async () => {
    const screen = { ...sources(async () => "server"), pending: vi.fn(async () => true) };
    const answer = await serverOrCopy(screen, new AbortController().signal, true);
    expect(answer).toEqual({ failed: false, fromCopy: true, value: "copy" });
    expect(screen.ask).not.toHaveBeenCalled();
    const sent = { ...sources(async () => "server"), pending: vi.fn(async () => false) };
    expect((await serverOrCopy(sent, new AbortController().signal, true)).value).toBe("server");
  });

  it("falls back on the copy, and says the server failed, when it does not answer", async () => {
    const screen = sources(async () => {
      throw new Error("503");
    });
    const answer = await serverOrCopy(screen, new AbortController().signal, true);
    expect(answer).toEqual({ failed: true, fromCopy: true, value: "copy" });
    expect(screen.keep).not.toHaveBeenCalled();
  });

  it("lets an abort through rather than answering it with the copy", async () => {
    const controller = new AbortController();
    const screen = sources(async () => {
      controller.abort();
      throw new DOMException("aborted", "AbortError");
    });
    await expect(serverOrCopy(screen, controller.signal, true)).rejects.toThrow("aborted");
    expect(screen.copy).not.toHaveBeenCalled();
  });

  it("keeps the server's answer when the device cannot store it", async () => {
    const screen = sources(async () => "server");
    screen.keep.mockRejectedValueOnce(new Error("QuotaExceededError"));
    const answer = await serverOrCopy(screen, new AbortController().signal, true);
    expect(answer).toEqual({ failed: false, fromCopy: false, value: "server" });
  });

  it("keeps the server's answer for the usual time, and a copy for none", () => {
    expect(serverOrCopyStaleTime({ failed: false, fromCopy: false, value: 1 })).toBe(
      defaultStaleTime,
    );
    expect(serverOrCopyStaleTime({ failed: true, fromCopy: true, value: 1 })).toBe(0);
    expect(serverOrCopyStaleTime({ failed: false, fromCopy: true, value: 1 })).toBe(0);
    expect(serverOrCopyStaleTime(undefined)).toBe(defaultStaleTime);
  });
});
