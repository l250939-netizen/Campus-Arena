import { useEffect, useCallback, useState } from "react";
import { apiRequest } from "../../services/api";
const key = "arena.account";
function remembered() {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function remember(id) {
  try {
    if (id) localStorage.setItem(key, id);
    else localStorage.removeItem(key);
  } catch {
    return false;
  }
  return true;
}
export function useAccount() {
  const [account, setAccount] = useState(null);
  const [notice, setNotice] = useState("");
  const [checking, setChecking] = useState(
    () => location.pathname === "/" && !!remembered(),
  );
  const signOut = useCallback((token, message) => {
    setAccount((previous) => (previous?.token === token ? null : previous));
    setNotice(message);
  }, []);
  function login(user, token, persist) {
    remember(persist ? user.id : null);
    setAccount({ user, token, persist });
    setNotice("");
  }
  useEffect(() => {
    if (!checking && !account?.persist) return;
    const id = remembered();
    const controller = new AbortController();
    const timer = setTimeout(
      async () => {
        try {
          const restored = await apiRequest("/api/auth/restore", {
            method: "POST",
            body: JSON.stringify({ id }),
            signal: AbortSignal.any([
              controller.signal,
              AbortSignal.timeout(45000),
            ]),
          });
          if (!controller.signal.aborted && remembered() === id)
            setAccount({ ...restored, persist: true });
        } catch (error) {
          if (controller.signal.aborted) return;
          if (error.status === 401 && remembered() === id) remember(null);
          setAccount(null);
          setNotice("Please log in again.");
        } finally {
          if (!controller.signal.aborted) setChecking(false);
        }
      },
      checking ? 0 : 55 * 60000,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [checking, account?.persist, account?.token]);
  useEffect(() => {
    function changed(event) {
      if (
        event.key === key &&
        account?.persist &&
        event.newValue !== account.user.id
      )
        signOut(account.token, "Signed out on this device.");
    }
    window.addEventListener("storage", changed);
    return () => window.removeEventListener("storage", changed);
  }, [account, signOut]);
  return {
    account,
    notice,
    checking,
    login,
    signOut,
    update: (user) => setAccount((old) => (old ? { ...old, user } : old)),
    forget: () => remember(null),
  };
}
