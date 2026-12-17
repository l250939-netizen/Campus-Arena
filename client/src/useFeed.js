import { useCallback, useEffect, useRef, useState } from "react";

export function useFeed(request, path, enabled) {
  const [state, setState] = useState({ items: [], loading: false, error: "" });
  const [page, setPage] = useState({ path, offset: 0 });
  const offset = page.path === path ? page.offset : 0;
  function setOffset(value) {
    setPage({ path, offset: value });
  }
  if (page.path !== path) setPage({ path, offset: 0 });
  const current = useRef(null);
  const active = useRef("");
  const key = path + ":" + offset;
  useEffect(() => {
    active.current = key;
    return () => {
      active.current = "";
    };
  }, [key]);
  const load = useCallback(async () => {
    if (!enabled || active.current !== key) return;
    current.current?.abort();
    const controller = new AbortController();
    current.current = controller;
    const { signal } = controller;
    setState((previous) => ({ ...previous, loading: true, error: "" }));
    try {
      const separator = path.includes("?") ? "&" : "?";
      let hasMore = false;
      const data = await request(
        "/api/" + path + separator + "offset=" + offset,
        {
          signal,
          onPage: (value) => {
            hasMore = value;
          },
        },
      );
      if (!signal.aborted) {
        if (!data.length && offset > 0) {
          setPage({ path, offset: Math.max(0, offset - 24) });
          return;
        }
        setState({ key, items: data, hasMore, loading: false, error: "" });
      }
    } catch (err) {
      if (!signal.aborted)
        setState({ key, items: [], loading: false, error: err.message });
    }
  }, [request, path, enabled, offset, key]);
  useEffect(() => {
    const timer = setTimeout(load, 0);
    window.addEventListener("arena-safety-change", load);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("arena-safety-change", load);
      current.current?.abort();
    };
  }, [load]);
  return {
    ...(state.key === key
      ? state
      : { items: [], loading: Boolean(enabled), error: "" }),
    load,
    offset,
    setOffset,
  };
}
