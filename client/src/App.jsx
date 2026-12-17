import Admin from "./features/safety/Admin";
import Policies from "./features/safety/Policies";
import "./features/safety/safety.css";
import { useFeed } from "./useFeed";
import { useAccount } from "./features/account/useAccount";
import Account from "./features/account/Account";
import Auth from "./components/Auth";
import Support from "./components/Support";
import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "./services/api";
import Sessions from "./features/sessions/Sessions";
import Carpools from "./features/carpools/Carpools";
import Notices from "./components/Notices";
import "./App.css";
import "./Arena.css";
import "./features/account/account.css";

// Rewards are paused on main. Restore from the feature/rewards branch.

function App() {
  const [waiting, setWaiting] = useState(false);
  useEffect(() => {
    function show(event) {
      setWaiting(event.detail);
    }
    window.addEventListener("arena-waiting", show);
    return () => window.removeEventListener("arena-waiting", show);
  }, []);
  const { account, notice, checking, login, signOut, update, forget } =
    useAccount();
  if (checking) return <main role="status">Restoring your account…</main>;
  return (
    <>
      {waiting && (
        <p role="status" className="server-wait">
          Waiting for the server. It may be waking up…
        </p>
      )}
      {!account && notice && <p role="status">{notice}</p>}
      <Arena
        key={account?.user.id || "guest"}
        user={account?.user}
        authToken={account?.token}
        handleLogin={login}
        update={update}
        forget={forget}
        signOut={signOut}
      />
    </>
  );
}

function Arena({ user, authToken, handleLogin, update, forget, signOut }) {
  const [view, setView] = useState("Sessions");
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const request = useCallback(
    (path, options) => apiRequest(path, options, authToken, signOut),
    [authToken, signOut],
  );
  useEffect(() => {
    if (!authToken) return;
    const timeout = setTimeout(
      () => signOut(authToken, "Your session expired. Please log in again."),
      3600000,
    );
    return () => clearTimeout(timeout);
  }, [authToken, signOut]);

  const inbox = useFeed(request, "account/notifications", authToken);
  const refreshInbox = inbox.load;
  useEffect(() => {
    if (!authToken) return;
    const timer = setInterval(() => {
      if (!document.hidden) refreshInbox();
    }, 60000);
    return () => clearInterval(timer);
  }, [authToken, refreshInbox]);
  const unread = inbox.items.filter((item) => item.unread).length;
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  function navigate(next) {
    if (next === "Notifications") refreshInbox();
    setView(next);
    setError("");
    setSuccess("");
    window.scrollTo({ top: 0, behavior: "instant" });
  }
  async function handleLogout() {
    forget();
    let message = "Signed out.";
    try {
      await request("/api/auth/logout", {
        method: "POST",
        signal: AbortSignal.timeout(5000),
      });
    } catch {
      message = "Signed out locally. Other sessions may still be active.";
    }
    signOut(authToken, message);
  }
  return (
    <main className={user ? "workspace" : "entry"}>
      <header className="site-header">
        <span className="brand">
          <svg width="40" height="38" viewBox="0 0 40 38" aria-hidden="true">
            <path
              fill="currentColor"
              d="M0 32 16 5h9L9 32zm13 0L27 9l5 8-9 15zm14 0 7-12 6 12z"
            />
          </svg>
          CampusArena
        </span>
        <span className="header-tag">
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z" />
            <circle cx="12" cy="10" r="2.5" />
          </svg>
          FAST Islamabad
        </span>
      </header>
      <div className={user ? "member" : "entry-layout"}>
        {!user && (
          <section className="hero">
            <h1>
              Find your people.
              <br />
              Start a session.
            </h1>
            <p>Join a game, set up a study group or share a ride to campus.</p>
          </section>
        )}
        <Auth user={user} onLogin={handleLogin} onLogout={handleLogout} />
      </div>
      {user && (
        <>
          <nav aria-label="Campus activities" className="activity-nav">
            {[
              "Sessions",
              "Carpools",
              "My activity",
              "Notifications",
              "Profile",
              ...(user.admin ? ["Admin"] : []),
              "Create session",
            ].map((tab) => (
              <button
                type="button"
                key={tab}
                aria-current={view === tab ? "page" : undefined}
                onClick={() => navigate(tab)}
              >
                {tab === "Create session" ? "+ Create session" : tab}
                {tab === "Notifications" && unread > 0 && (
                  <span className="unread" aria-label={unread + " unread"}>
                    {unread}
                  </span>
                )}
              </button>
            ))}
          </nav>
          <Notices success={success} error={error} />
          {["My activity", "Notifications", "Profile"].includes(view) && (
            <Account
              inbox={inbox}
              key={view}
              view={view}
              request={request}
              user={user}
              update={update}
              deleted={() => {
                forget();
                signOut(authToken, "Account deleted.");
              }}
            />
          )}
          {user.admin && view === "Admin" && (
            <Admin user={user} request={request} />
          )}
          <Carpools
            user={user}
            authToken={authToken}
            view={view}
            now={now}
            request={request}
          />
          <Sessions
            user={user}
            authToken={authToken}
            view={view}
            now={now}
            request={request}
            navigate={navigate}
            setError={setError}
            setSuccess={setSuccess}
          />
        </>
      )}
      <Support user={user} />
      <Policies />
    </main>
  );
}

export default App;
