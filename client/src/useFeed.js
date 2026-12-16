import { useCallback, useEffect, useRef, useState } from "react";
import { API_BASE_URL } from "./config";

export function useFeed(request, path, enabled) {
  const [state, setState] = useState({ items: [], loading: false, error: "" });
  const [offset, setOffset] = useState(0);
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
      const response = await request(
        API_BASE_URL + "/api/" + path + separator + "offset=" + offset,
        { signal },
      );
      const data = await response.json();
      if (!response.ok) throw Error(data.message || "Could not fetch records.");
      if (!signal.aborted) setState({ items: data, loading: false, error: "" });
    } catch (err) {
      if (!signal.aborted)
        setState({ items: [], loading: false, error: err.message });
    }
  }, [request, path, enabled, offset, key]);
  useEffect(() => {
    const timer = setTimeout(load, 0);
    return () => {
      clearTimeout(timer);
      current.current?.abort();
    };
  }, [load]);
  return { ...state, load, offset, setOffset };
}
