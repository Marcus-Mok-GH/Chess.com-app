const RELOAD_COOLDOWN_MS = 30_000;
const RELOAD_KEY_PREFIX = "playchess:chunk-reload:";
const CHUNK_LOAD_ERROR =
  /failed to fetch dynamically imported module|importing a module script failed|error loading dynamically imported module/i;

function getErrorMessage(error) {
  if (typeof error === "string") return error;
  if (error && typeof error.message === "string") return error.message;
  return "";
}

export function isChunkLoadError(error) {
  return CHUNK_LOAD_ERROR.test(getErrorMessage(error));
}

/**
 * Recover when a tab still holds an old Vite bundle after a deployment and
 * requests a fingerprinted chunk that is no longer present. Retry once per
 * route within a short window so a genuinely broken release cannot cause an
 * endless reload loop.
 */
export function installChunkLoadRecovery(
  targetWindow = window,
  now = Date.now,
) {
  const reloadKey = `${RELOAD_KEY_PREFIX}${targetWindow.location.pathname}`;
  let reloadRequested = false;

  const reloadForStaleChunk = (event) => {
    event?.preventDefault?.();
    if (reloadRequested) return;

    let lastReloadAt = 0;
    try {
      lastReloadAt =
        Number(targetWindow.sessionStorage.getItem(reloadKey)) || 0;
    } catch {
      // Storage can be unavailable in restricted browsing contexts; still retry.
    }

    if (lastReloadAt > 0 && now() - lastReloadAt < RELOAD_COOLDOWN_MS) {
      return;
    }

    reloadRequested = true;
    try {
      targetWindow.sessionStorage.setItem(reloadKey, String(now()));
    } catch {
      // The local in-memory guard still prevents duplicate reloads this page.
    }
    targetWindow.location.reload();
  };

  const onUnhandledRejection = (event) => {
    if (isChunkLoadError(event?.reason)) reloadForStaleChunk(event);
  };

  const onWindowError = (event) => {
    if (isChunkLoadError(event?.message)) reloadForStaleChunk(event);
  };

  targetWindow.addEventListener("vite:preloadError", reloadForStaleChunk);
  targetWindow.addEventListener("unhandledrejection", onUnhandledRejection);
  targetWindow.addEventListener("error", onWindowError, true);

  return () => {
    targetWindow.removeEventListener("vite:preloadError", reloadForStaleChunk);
    targetWindow.removeEventListener(
      "unhandledrejection",
      onUnhandledRejection,
    );
    targetWindow.removeEventListener("error", onWindowError, true);
  };
}
