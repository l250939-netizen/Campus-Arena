import { useCallback, useEffect, useState } from "react";
import { API_BASE_URL } from "../config";

const API_URL = `${API_BASE_URL}/api/auth`;

function Auth({ user, onLogin, onLogout, onEmailVerified }) {
  const [mode, setMode] = useState("login");

  const [form, setForm] = useState({
    fullName: "",
    email: "",
    password: "",
    gender: "Prefer not to say",
  });

  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [verificationToken, setVerificationToken] = useState("");
  const [pendingVerificationEmail, setPendingVerificationEmail] = useState("");
  const [link] = useState(() => {
    const { pathname, hash, search } = window.location;
    const params = new URLSearchParams(hash.slice(1) || search);
    return {
      pathname,
      token: params.get("token"),
      verified: params.get("verified"),
    };
  });
  const [resetToken, setResetToken] = useState(
    link.pathname === "/reset-password" ? link.token : "",
  );
  const [confirmToken, setConfirmToken] = useState(
    link.pathname === "/verify-email" ? link.token : "",
  );

  const completeVerification = useCallback(
    async (token) => {
      setSubmitting(true);
      setError("");
      setMessage("");

      try {
        const response = await fetch(`${API_URL}/verify-email`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ token }),
        });

        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.message || "Could not verify this email.");
        }

        setVerificationToken("");
        setConfirmToken("");
        setMessage(
          data.message || "Email verified successfully. You can now log in.",
        );
        onEmailVerified?.(data.user);
      } catch (err) {
        setError(err.message);
      } finally {
        setSubmitting(false);
      }
    },
    [onEmailVerified],
  );

  useEffect(() => {
    if (
      ["/verify-email", "/verify-email-result", "/reset-password"].includes(
        link.pathname,
      )
    )
      window.history.replaceState({}, document.title, "/");
  }, [link]);

  async function recover(event) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch(
        API_URL + (resetToken ? "/reset-password" : "/forgot-password"),
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            resetToken
              ? { token: resetToken, password: form.password }
              : { email: form.email },
          ),
        },
      );
      const result = await response.json();
      if (!response.ok) throw Error(result.message);
      setResetToken("");
      switchMode("login");
      setMessage(result.message);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  function updateForm(event) {
    const { name, value } = event.target;

    setForm((previous) => ({
      ...previous,
      [name]: value,
    }));
  }

  function switchMode(nextMode) {
    setMode(nextMode);
    setResetToken("");
    setPendingVerificationEmail("");
    setVerificationToken("");
    setMessage("");
    setError("");
    setForm({
      fullName: "",
      email: "",
      password: "",
      gender: "Prefer not to say",
    });
  }

  async function handleResendVerification() {
    const email = pendingVerificationEmail || user?.email || form.email.trim();
    if (!email) {
      return;
    }

    setSubmitting(true);
    setError("");
    setMessage("");

    try {
      const response = await fetch(`${API_URL}/resend-verification`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ email }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Could not resend verification email.");
      }

      setMessage(data.message || "Verification email sent.");
      setVerificationToken(data.verificationToken || "");
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();

    setSubmitting(true);
    setError("");
    setMessage("");

    try {
      const endpoint = mode === "register" ? "/register" : "/login";

      const payload =
        mode === "register"
          ? {
              fullName: form.fullName.trim(),
              email: form.email.trim(),
              password: form.password,
              confirmPassword: form.password,
              university: "FAST Islamabad",
              gender: form.gender,
            }
          : {
              email: form.email.trim(),
              password: form.password,
            };

      const response = await fetch(`${API_URL}${endpoint}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      const data = await response.json();

      if (!response.ok) {
        if (response.status === 403 && data.requiresEmailVerification) {
          setPendingVerificationEmail(data.email || form.email.trim());
        }
        throw new Error(data.message || "Something went wrong.");
      }

      if (mode === "register") {
        setMessage(
          data.message || "Account created. Please verify your email.",
        );
        setVerificationToken(data.verificationToken || "");
        setPendingVerificationEmail(form.email.trim());

        setMode("login");
        setForm({
          fullName: "",
          email: form.email,
          password: "",
          gender: "Prefer not to say",
        });
      } else {
        onLogin(data.user, data.token);
        setForm({
          fullName: "",
          email: "",
          password: "",
          gender: "Prefer not to say",
        });
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  function renderLocalVerification() {
    if (!verificationToken) {
      return null;
    }

    return (
      <div className="verification-token">
        <p>Development verification token</p>
        <code>{verificationToken}</code>
        <button
          type="button"
          className="secondary-action"
          onClick={() => completeVerification(verificationToken)}
          disabled={submitting}
        >
          {submitting ? "Verifying..." : "Verify email"}
        </button>
      </div>
    );
  }

  if (user) {
    return (
      <section className="auth-panel">
        <p className="auth-eyebrow">YOUR ACCOUNT</p>
        <h2>Welcome, {user.fullName}!</h2>
        <p>{user.email}</p>

        <p className="verification-note">
          Email verification:{" "}
          {user.emailVerified ? "Verified" : "Not verified yet"}
        </p>

        {!user.emailVerified && (
          <button
            type="button"
            className="secondary-action"
            onClick={handleResendVerification}
            disabled={submitting}
          >
            {submitting ? "Sending..." : "Send verification email"}
          </button>
        )}

        {message && <p className="success-message">{message}</p>}
        {error && <p className="error-message">{error}</p>}
        {pendingVerificationEmail && (
          <button
            type="button"
            className="secondary-action"
            onClick={handleResendVerification}
            disabled={submitting}
          >
            {submitting ? "Sending..." : "Resend verification email"}
          </button>
        )}
        {renderLocalVerification()}

        <button type="button" className="auth-submit" onClick={onLogout}>
          Log out on all devices
        </button>
      </section>
    );
  }

  return (
    <section className="auth-panel" id="account">
      <p className="auth-eyebrow">JOIN THE ARENA</p>

      <h2>
        {resetToken
          ? "Choose a new password"
          : mode === "register"
            ? "Create your CampusArena account"
            : "Welcome back"}
      </h2>

      <div className="auth-tabs">
        <button
          type="button"
          className={mode === "login" ? "active" : ""}
          onClick={() => switchMode("login")}
        >
          Log in
        </button>

        <button
          type="button"
          className={mode === "register" ? "active" : ""}
          onClick={() => switchMode("register")}
        >
          Register
        </button>
      </div>

      {confirmToken && (
        <button
          className="auth-submit"
          disabled={submitting}
          onClick={() => completeVerification(confirmToken)}
        >
          Confirm my email
        </button>
      )}
      {link.pathname === "/verify-email" && !link.token && (
        <p role="alert">Missing verification token. Request a new email.</p>
      )}
      {link.pathname === "/verify-email-result" && (
        <p>
          {link.verified === "1"
            ? "Email verified."
            : "Request a new verification link."}
        </p>
      )}
      {resetToken ? (
        <form className="auth-form" onSubmit={recover}>
          <label>
            New password
            <input
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              value={form.password}
              name="password"
              onChange={updateForm}
            />
          </label>
          <button className="auth-submit" disabled={submitting}>
            Reset password
          </button>
        </form>
      ) : (
        <form className="auth-form" onSubmit={handleSubmit}>
          {mode === "register" && (
            <label>
              Full name
              <input
                type="text"
                name="fullName"
                value={form.fullName}
                onChange={updateForm}
                placeholder="Your full name"
                minLength={2}
                maxLength={100}
                autoComplete="name"
                required
              />
            </label>
          )}

          <label>
            Email
            <input
              type="email"
              name="email"
              value={form.email}
              onChange={updateForm}
              placeholder="you@example.com"
              autoComplete="email"
              required
            />
          </label>

          {mode === "register" && (
            <label>
              Gender
              <select name="gender" value={form.gender} onChange={updateForm}>
                <option value="Prefer not to say">Prefer not to say</option>
                <option value="Female">Female</option>
                <option value="Male">Male</option>
              </select>
            </label>
          )}

          <label>
            Password
            <input
              type="password"
              name="password"
              value={form.password}
              onChange={updateForm}
              placeholder="At least 8 characters"
              minLength={mode === "register" ? 8 : undefined}
              maxLength={128}
              autoComplete={
                mode === "register" ? "new-password" : "current-password"
              }
              required
            />
          </label>

          <button className="auth-submit" type="submit" disabled={submitting}>
            {submitting
              ? "Please wait..."
              : mode === "register"
                ? "Create account →"
                : "Log in →"}
          </button>
        </form>
      )}
      {!resetToken && mode === "login" && (
        <button
          className="secondary-action"
          type="button"
          disabled={submitting || !form.email.trim()}
          onClick={recover}
        >
          Email me a password reset link
        </button>
      )}

      {message && <p className="success-message">{message}</p>}
      {error && <p className="error-message">{error}</p>}
      {pendingVerificationEmail && (
        <button
          type="button"
          className="secondary-action"
          onClick={handleResendVerification}
          disabled={submitting}
        >
          {submitting ? "Sending..." : "Resend verification email"}
        </button>
      )}
      {renderLocalVerification()}

      <p className="auth-footnote">
        All email providers are welcome. Verification confirms email ownership
        only. Campus affiliation and gender are self-reported.
      </p>
    </section>
  );
}

export default Auth;
