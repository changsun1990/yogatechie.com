import { useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { authErrorMessage, useAuth } from "../data/auth";
import { Icon, Logo } from "../components/Icon";
import { Spinner } from "../components/ui";

type Mode = "signin" | "signup" | "reset";

/** Other ways in; each makes or opens the same YogaGeek account as in the iPhone app */
const PROVIDERS = [
  { icon: "google", label: "Google", signIn: "signInWithGoogle" },
  { icon: "apple", label: "Apple", signIn: "signInWithApple" },
  { icon: "facebook", label: "Facebook", signIn: "signInWithFacebook" },
] as const;

/** Sign in, create an account, or reset a password; the same accounts as the iPhone app */
export function AuthPage({ mode }: { mode: Mode }) {
  const auth = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = params.get("next") ?? "/";
  // Facebook Login is in Meta's review: until it's approved, only links with ?facebook (the one given to the reviewers) show it
  const providers = PROVIDERS.filter((provider) => provider.icon !== "facebook" || params.has("facebook"));
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [resetSent, setResetSent] = useState(false);

  const withNext = (path: string) => (params.get("next") ? `${path}?next=${encodeURIComponent(next)}` : path);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (e) {
      setError(authErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (mode === "reset") {
      return run(async () => {
        await auth.sendPasswordReset(email);
        setResetSent(true);
      });
    }
    if (mode === "signup" && password.length < 6) {
      return setError("Password must be at least 6 characters.");
    }
    run(async () => {
      if (mode === "signup") await auth.signUp(email, password, name);
      else await auth.signIn(email, password);
      navigate(next, { replace: true });
    });
  }

  const titles: Record<Mode, [string, string]> = {
    signin: ["Welcome back", "Sign in to continue your yoga journey"],
    signup: ["Create your account", "Start your yoga journey today"],
    reset: ["Reset your password", "We'll email you a link to choose a new one"],
  };

  return (
    <div className="auth-page">
      <section className="auth-art">
        <Link className="brand brand-light" to="/"><Logo size={36} /><span>YogaGeek</span></Link>
        <div className="auth-art-copy">
          <h2>Design your perfect <em>yoga flow</em></h2>
          <ul>
            <li><Icon name="explore" />Explore 370+ poses with cues and Sanskrit pronunciation</li>
            <li><Icon name="sequences" />Build sequences section by section</li>
            <li><Icon name="play" />Practice with guided timers and a calm voice</li>
            <li><Icon name="community" />Share flows with the community</li>
          </ul>
        </div>
      </section>

      <section className="auth-panel">
        <form className="auth-form" onSubmit={submit}>
          <Link className="brand auth-mobile-brand" to="/"><Logo size={34} /><span>YogaGeek</span></Link>
          <h1>{titles[mode][0]}</h1>
          <p className="muted">{titles[mode][1]}</p>

          {mode === "reset" && resetSent ? (
            <div className="notice notice-success">
              <Icon name="check" />
              <span>Check your email for a link to reset your password.</span>
            </div>
          ) : (
            <>
              {mode === "signup" && (
                <label className="field">
                  <span>Display name</span>
                  <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" placeholder="Your name" />
                </label>
              )}
              <label className="field">
                <span>Email</span>
                <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" placeholder="you@example.com" />
              </label>
              {mode !== "reset" && (
                <label className="field">
                  <span className="field-label-row">
                    Password
                    {mode === "signin" && <Link to={withNext("/reset")} className="link-small">Forgot password?</Link>}
                  </span>
                  <input
                    type="password" required value={password} onChange={(e) => setPassword(e.target.value)}
                    autoComplete={mode === "signup" ? "new-password" : "current-password"}
                    placeholder={mode === "signup" ? "At least 6 characters" : "Your password"}
                  />
                </label>
              )}
              {error && <div className="notice notice-error" role="alert">{error}</div>}
              <button className="btn btn-primary btn-block btn-lg" disabled={busy}>
                {busy && <Spinner small />}
                {mode === "signin" ? "Sign In" : mode === "signup" ? "Create Account" : "Send Reset Link"}
              </button>
            </>
          )}

          {mode !== "reset" && (
            <>
              <div className="divider-or"><span>or</span></div>
              <div className="auth-providers">
                {providers.map(({ icon, label, signIn }) => (
                  <button key={icon} type="button" className="btn btn-secondary btn-block btn-lg" disabled={busy} onClick={() => run(async () => {
                    await auth[signIn]();
                    navigate(next, { replace: true });
                  })}>
                    <Icon name={icon} />Continue with {label}
                  </button>
                ))}
              </div>
            </>
          )}

          <p className="auth-switch">
            {mode === "signin" && <>Don't have an account? <Link to={withNext("/signup")}>Sign up</Link></>}
            {mode === "signup" && <>Already have an account? <Link to={withNext("/signin")}>Sign in</Link></>}
            {mode === "reset" && <Link to={withNext("/signin")}>Back to sign in</Link>}
          </p>
          {mode !== "reset" && <p className="auth-switch guest-link">Not ready yet? <Link to="/">Look around YogaGeek first</Link></p>}
          {mode === "signup" && (
            <p className="fine-print center">
              By creating an account you agree to the <a href="/terms.html">Terms of Service</a> and <a href="/privacy.html">Privacy Policy</a>.
            </p>
          )}
        </form>
      </section>
    </div>
  );
}
