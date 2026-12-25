import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useCountUp } from "./useCountUp";

describe("useCountUp", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("never goes below its start or past its target, even with early frame timestamps", () => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
      frames.push(cb);
      return frames.length;
    });
    vi.stubGlobal("cancelAnimationFrame", () => undefined);
    const { result } = renderHook(() => useCountUp(119, 900));
    const seen: number[] = [];
    // timestamps deliberately start "in the past"
    for (const ts of [-50, 0, 200, 450, 700, 950, 1200]) {
      const cb = frames.shift();
      if (!cb) break;
      act(() => cb(ts));
      seen.push(result.current);
    }
    expect(Math.min(...seen)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...seen)).toBeLessThanOrEqual(119);
    expect(result.current).toBe(119);
  });
});
