import { describe, expect, it, vi } from "vitest";
import {
  installChunkLoadRecovery,
  isChunkLoadError,
} from "./chunkLoadRecovery";

function createWindow() {
  const listeners = new Map();
  const storage = new Map();
  return {
    location: { pathname: "/home", reload: vi.fn() },
    sessionStorage: {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
    },
    addEventListener: (type, listener) => listeners.set(type, listener),
    removeEventListener: (type, listener) => {
      if (listeners.get(type) === listener) listeners.delete(type);
    },
    dispatch: (type, event) => listeners.get(type)?.(event),
  };
}

describe("chunkLoadRecovery", () => {
  it("recognizes dynamic-import fetch failures but ignores unrelated errors", () => {
    expect(
      isChunkLoadError(
        new TypeError("Failed to fetch dynamically imported module"),
      ),
    ).toBe(true);
    expect(isChunkLoadError("Importing a module script failed")).toBe(true);
    expect(isChunkLoadError(new Error("Network request failed"))).toBe(false);
  });

  it("prevents Vite’s preload error from surfacing and reloads once", () => {
    const targetWindow = createWindow();
    const preventDefault = vi.fn();
    const detach = installChunkLoadRecovery(targetWindow, () => 1_000);

    targetWindow.dispatch("vite:preloadError", { preventDefault });
    targetWindow.dispatch("vite:preloadError", { preventDefault });

    expect(preventDefault).toHaveBeenCalledTimes(2);
    expect(targetWindow.location.reload).toHaveBeenCalledTimes(1);
    detach();
  });

  it("recovers from a dynamic-import unhandled rejection", () => {
    const targetWindow = createWindow();
    const preventDefault = vi.fn();
    installChunkLoadRecovery(targetWindow, () => 2_000);

    targetWindow.dispatch("unhandledrejection", {
      reason: new TypeError("Failed to fetch dynamically imported module"),
      preventDefault,
    });

    expect(preventDefault).toHaveBeenCalledOnce();
    expect(targetWindow.location.reload).toHaveBeenCalledOnce();
  });

  it("does not reload repeatedly for a persistent missing chunk", () => {
    const targetWindow = createWindow();
    targetWindow.sessionStorage.setItem("playchess:chunk-reload:/home", "5000");
    const reload = vi.fn();
    targetWindow.location.reload = reload;
    installChunkLoadRecovery(targetWindow, () => 10_000);

    targetWindow.dispatch("vite:preloadError", { preventDefault: vi.fn() });

    expect(reload).not.toHaveBeenCalled();
  });
});
