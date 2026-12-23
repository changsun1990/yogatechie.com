import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { openBillingPortal, redeemBetaCode, startCheckout } from "../data/api";
import { useAuth } from "../data/auth";
import { useData } from "../data/store";
import { Icon, type IconName } from "../components/Icon";
import { usePremium } from "../components/premium";
import { Spinner, useToast } from "../components/ui";
import { track } from "../lib/analytics";
import { formatDate } from "../lib/format";
import type { Billing } from "../lib/models";

const FEATURES: { icon: IconName; title: string; detail: string }[] = [
  { icon: "sequences", title: "Build your own sequences", detail: "Design, organize and edit sequences for any class or practice — sections, durations, breath and your own cues." },
  { icon: "play", title: "Guided practice", detail: "Practice with pose-by-pose or section timers, pose photos, and a calm voice reading names and cues." },
  { icon: "community", title: "Community sequences", detail: "Open, practice, like and save the sequences other yogis share, and share your own." },
  { icon: "music", title: "Music for your practice", detail: "Practice to YogaGeek's own calm music, or play your playlists from Spotify or Apple Music." },
];

export function PremiumPage() {
  const [params] = useSearchParams();
  const { billing } = useData();
  const { isPremium, trialAvailable } = usePremium();
  const { user } = useAuth();
  const navigate = useNavigate();
  const here = useLocation();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const checkout = params.get("checkout");
  const next = params.get("next");
  const nextPath = next && next.startsWith("/") && !next.startsWith("//") ? next : null;
  // Beta testers get a link with their code in it
  const betaCode = params.get("code") ?? "";
  const [waitedTooLong, setWaitedTooLong] = useState(false);
  const welcomed = useRef(false);

  // Back from Stripe: Premium switches on as soon as Stripe tells the server, usually within seconds
  useEffect(() => {
    if (checkout !== "success" || isPremium) return;
    const timer = setTimeout(() => setWaitedTooLong(true), 45_000);
    return () => clearTimeout(timer);
  }, [checkout, isPremium]);

  useEffect(() => {
    // Once, when Premium switches on after checkout
    if (checkout === "success" && isPremium && !welcomed.current) {
      welcomed.current = true;
      track(billing.status === "trialing" ? "start_trial" : "subscribe");
      toast.show("Welcome to YogaGeek Premium!", "success");
      if (nextPath) navigate(nextPath, { replace: true });
    }
  }, [checkout, isPremium, billing.status, nextPath, navigate, toast]);

  async function subscribe() {
    // Premium belongs to an account, so guests make one first and come back here
    if (!user) return navigate(`/signup?next=${encodeURIComponent(here.pathname + here.search)}`);
    setBusy(true);
    track("begin_checkout", { currency: "USD", value: 4.99 });
    try {
      location.assign(await startCheckout(nextPath ?? undefined));
    } catch (error) {
      console.error("[YogaGeek] Starting checkout failed", error);
      // The server refuses a second subscription; this page just hasn't heard about the first one yet
      const alreadyPremium = (error as { code?: string })?.code === "functions/failed-precondition";
      toast.show(alreadyPremium ? "You already have Premium. Reload the page if it isn't showing yet." : "Couldn't start checkout. Please try again in a moment.", alreadyPremium ? "success" : "error");
      setBusy(false);
    }
  }

  /** Stripe's billing page, where a free month that started without a card gets one */
  async function addCard() {
    setBusy(true);
    try {
      location.assign(await openBillingPortal());
    } catch (error) {
      console.error("[YogaGeek] Opening the billing page failed", error);
      toast.show("Couldn't open your billing details. Please try again in a moment.", "error");
      setBusy(false);
    }
  }

  if (checkout === "success" && !isPremium) {
    return (
      <div className="page premium-page">
        <div className="premium-status card">
          {waitedTooLong ? (
            <>
              <h1>Almost there</h1>
              <p>Your subscription went through, but it's taking longer than usual to switch on. It will appear here on its own — or refresh in a minute. If it doesn't, email <a href="mailto:support@yogatechie.com">support@yogatechie.com</a>.</p>
            </>
          ) : (
            <>
              <Spinner />
              <h1>Setting up Premium…</h1>
              <p className="muted">This only takes a moment.</p>
            </>
          )}
        </div>
      </div>
    );
  }

  if (isPremium) {
    const needsCard = !billing.beta && billing.status === "trialing" && !billing.hasPaymentMethod && !billing.cancelAtPeriodEnd;
    return (
      <div className="page premium-page">
        <div className="premium-status card">
          <div className="premium-card-icon"><Icon name="check" size={26} /></div>
          <h1>{billing.beta ? "You're a beta tester" : "You're Premium"}</h1>
          <p className="muted">
            {billing.beta ? "Premium is free for you while you help test YogaGeek. Thank you!"
              : billing.status === "trialing" && billing.trialEnd
                ? `Your free month runs until ${formatDate(billing.trialEnd)}.${needsCard ? " Add a card before then to keep Premium for $4.99/month." : ""}`
                : "Everything in YogaGeek is unlocked."}
          </p>
          <div className="hero-actions center">
            <Link className="btn btn-primary btn-lg" to={nextPath ?? "/sequences"}>{nextPath ? "Continue" : "Go to My Sequences"}</Link>
            {needsCard ? (
              <button className="btn btn-ghost btn-lg" onClick={addCard} disabled={busy}>{busy && <Spinner small />}Add a card</button>
            ) : !billing.beta && <Link className="btn btn-ghost btn-lg" to="/profile">Manage subscription</Link>}
          </div>
          {/* A subscriber who's been given a beta code can still use it, and needs to, or the subscription charges them */}
          {betaCode && !billing.beta && <BetaCodeForm initialCode={betaCode} note={subscriberBetaNote(billing)} />}
        </div>
      </div>
    );
  }

  return (
    <div className="page premium-page">
      {checkout === "cancel" && <div className="notice notice-info">Checkout was cancelled — you haven't been charged.</div>}
      <section className="paywall">
        <div className="paywall-copy">
          <span className="chip chip-accent"><Icon name="sparkles" size={14} />YogaGeek Premium</span>
          <h1>{trialAvailable ? <>Your first month is <em>free</em></> : <>Design, practice and <em>share</em></>}</h1>
          <p className="paywall-lead">Exploring every pose and joining community discussions are always free. Premium unlocks everything else, from building and practicing your own flows to opening the ones other yogis share.</p>
          <ul className="feature-list">
            {FEATURES.map((f) => (
              <li key={f.title}>
                <span className="feature-icon"><Icon name={f.icon} /></span>
                <span><strong>{f.title}</strong><span>{f.detail}</span></span>
              </li>
            ))}
          </ul>
        </div>

        <aside className="plan-card card">
          <h2>Premium</h2>
          <div className="price"><strong>$4.99</strong><span>/ month</span></div>
          {trialAvailable && <p className="trial-line"><Icon name="check" size={16} />30 days free, then $4.99/month</p>}
          <ul className="plan-points">
            {trialAvailable && <li><Icon name="check" size={16} />No card needed to start</li>}
            <li><Icon name="check" size={16} />Cancel anytime</li>
          </ul>
          <button className="btn btn-primary btn-lg btn-block" onClick={subscribe} disabled={busy}>
            {busy && <Spinner small />}{trialAvailable ? "Start your free month" : "Subscribe"}
          </button>
          <p className="fine-print">
            {trialAvailable
              ? "No card needed to start. To keep Premium after 30 days, add a card before your free month ends; it then renews at $4.99/month until you cancel. Without a card, Premium simply ends and you're never charged."
              : "Renews automatically at $4.99/month until you cancel."}
            {!user && " First, you'll create a free YogaGeek account."}
            {" "}Payments are handled securely by Stripe. By subscribing you agree to the <a href="/terms.html#subscriptions">Terms of Service</a> and <a href="/privacy.html">Privacy Policy</a>.
          </p>
          {/* Only on testers' links, so the page doesn't look like a beta to everyone else */}
          {betaCode && <BetaCodeForm initialCode={betaCode} />}
        </aside>
      </section>
    </div>
  );
}

/** Tells a subscriber who opens a beta link what redeeming changes, since they already see Premium */
function subscriberBetaNote(billing: Billing) {
  const end = billing.status === "trialing" ? billing.trialEnd : billing.currentPeriodEnd;
  const on = end ? ` on ${formatDate(end)}` : "";
  // A free month without a card ends by itself, like a cancelled one
  if (billing.cancelAtPeriodEnd || (billing.status === "trialing" && !billing.hasPaymentMethod)) return `Your Premium ends${on}. Redeem your beta code to keep it free after that.`;
  if (billing.status === "trialing") return `Your free month becomes a paid subscription${on}. Redeem your beta code to keep Premium free instead, and you won't be charged.`;
  return `Your subscription renews${on}. Redeem your beta code to get Premium free instead, and you won't be charged again.`;
}

/** For beta testers, who open a link with their single-use code: redeeming it turns on Premium free */
function BetaCodeForm({ initialCode, note }: { initialCode: string; note?: string }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const here = useLocation();
  const toast = useToast();
  const [code, setCode] = useState(initialCode);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function redeem(event: FormEvent) {
    event.preventDefault();
    const entered = code.trim();
    // Beta access belongs to an account, so guests make one first and come back with the code filled in
    if (!user) return navigate(`/signup?next=${encodeURIComponent(`${here.pathname}?code=${encodeURIComponent(entered)}`)}`);
    setBusy(true);
    setError("");
    try {
      await redeemBetaCode(entered);
      track("redeem_beta_code");
      toast.show(note ? "Beta access is on, and your subscription won't renew. Thank you for testing YogaGeek!" : "Beta access is on. Thank you for testing YogaGeek!", "success");
    } catch (failure) {
      console.error("[YogaGeek] Redeeming a beta code failed", failure);
      // The server explains a wrong or used code itself
      const { code: reason, message } = failure as { code?: string; message?: string };
      const explained = ["functions/not-found", "functions/already-exists", "functions/invalid-argument"].includes(reason ?? "");
      setError(explained && message ? message : "Couldn't use the code. Please try again in a moment.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="beta-form" onSubmit={redeem}>
      {note && <p className="beta-note">{note}</p>}
      <div className="field">
        <label className="field-label" htmlFor="beta-code">Beta code</label>
        <div className="beta-row">
          <input
            id="beta-code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="BETA-XXXX-XXXX"
            autoCapitalize="characters" autoComplete="off" spellCheck={false}
          />
          <button className={`btn ${note ? "btn-primary" : "btn-secondary"}`} type="submit" disabled={busy || !code.trim()}>{busy && <Spinner small />}Redeem</button>
        </div>
      </div>
      {error && <p className="field-hint error">{error}</p>}
    </form>
  );
}
