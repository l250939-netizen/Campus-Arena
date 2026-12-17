import { API_BASE_URL } from "../config";

export async function apiRequest(path, options = {}, token, onExpired) {
  if (!path.startsWith("/api/")) throw Error("Invalid API path.");
  const headers = new Headers(options.headers);
  if (options.body) headers.set("Content-Type", "application/json");
  if (token) headers.set("Authorization", "Bearer " + token);
  const { onPage, ...init } = options;
  const read = (init.method || "GET") === "GET";
  const key = Symbol();
  const slow = setTimeout(() => notify(key, true), 3500);
  try {
    let response;
    for (let attempt = 0; attempt < 2; attempt++) {
      const timeout = AbortSignal.timeout(read ? 20000 : 45000);
      const signal = init.signal
        ? AbortSignal.any([init.signal, timeout])
        : timeout;
      try {
        response = await window.fetch(API_BASE_URL + path, {
          ...init,
          signal,
          headers,
          credentials:
            path.startsWith("/api/auth/") || path === "/api/account"
              ? "include"
              : "omit",
        });
      } catch (error) {
        if (init.signal?.aborted) throw error;
        if (!read || attempt)
          throw Error(
            read
              ? "Connection unavailable. Check your network and retry."
              : "Could not confirm the request. Refresh before trying again.",
            { cause: error },
          );
      }
      if (response && ![502, 503, 504].includes(response.status)) break;
      if (!read || attempt)
        throw Error(
          read
            ? "The server is still starting or unavailable. Please retry."
            : "Could not confirm the request. Refresh before trying again.",
        );
      await response?.body?.cancel().catch(() => {});
      notify(key, true);
      const after = Number(response?.headers.get("Retry-After"));
      if (after > 5)
        throw Error("Service temporarily unavailable. Try again later.");
      await delay(
        after > 0 ? after * 1000 : 900 + Math.random() * 350,
        init.signal,
      );
    }
    if (response.status === 401 && token)
      onExpired?.(token, "Your session expired. Please log in again.");
    let data;
    try {
      data = response.status === 204 ? {} : await response.json();
    } catch {
      throw Error("Unexpected server response. Please retry.");
    }
    if (!response.ok) {
      const error = new Error(
        typeof data?.message === "string"
          ? data.message
          : "Request failed. Please retry.",
      );
      error.status = response.status;
      error.data = data;
      throw error;
    }
    onPage?.(response.headers.get("X-Has-More") === "true");
    return data;
  } finally {
    clearTimeout(slow);
    if (waiting.has(key)) notify(key, false);
  }
}
const waiting = new Set();
function notify(key, active) {
  if (active) waiting.add(key);
  else waiting.delete(key);
  window.dispatchEvent(
    new CustomEvent("arena-waiting", { detail: waiting.size > 0 }),
  );
}
function delay(ms, signal) {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", stop);
      resolve();
    }, ms);
    function stop() {
      clearTimeout(timer);
      reject(signal.reason);
    }
    signal?.addEventListener("abort", stop, { once: true });
  });
}
