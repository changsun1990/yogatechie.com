import { useCallback } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../data/auth";
import { useData } from "../data/store";
import { Icon } from "./Icon";

/** The YogaGeek Team's welcome sequence: everyone with an account can open and practice it, Premium or not */
export const WELCOME_SEQUENCE_ID = "welcome";

/** Premium status, and a way to run Premium actions that sends everyone else to the free-trial page first */
export function usePremium() {
  const { user } = useAuth();
  const { isPremium, billing, billingLoaded } = useData();
  const navigate = useNavigate();
  const location = useLocation();

  const requirePremium = useCallback((action: () => void, next: string = location.pathname) => {
    if (isPremium) {
      action();
    } else if (!user) {
      // Guests make a free account first, and come back here
      navigate(`/signup?next=${encodeURIComponent(location.pathname + location.search)}`);
    } else {
      navigate(`/premium?next=${encodeURIComponent(next)}`);
    }
  }, [isPremium, user, navigate, location.pathname, location.search]);

  const canOpenShared = useCallback((sharedId: string) => isPremium || sharedId === WELCOME_SEQUENCE_ID, [isPremium]);

  /** Opens a community sequence, or the free-trial page for one that needs Premium */
  const openShared = useCallback((sharedId: string) => {
    const to = `/community/sequences/${sharedId}`;
    if (canOpenShared(sharedId)) navigate(to);
    else requirePremium(() => navigate(to), to);
  }, [canOpenShared, requirePremium, navigate]);

  return {
    isPremium,
    billingLoaded,
    /** The free month is offered once per account */
    trialAvailable: !billing.trialUsed,
    requirePremium,
    /** Whether a community sequence can be opened and practiced */
    canOpenShared,
    openShared,
  };
}

export function PremiumBadge() {
  return <span className="premium-badge"><Icon name="lock" size={12} />Premium</span>;
}

/** Stands in for a Premium screen when the user isn't subscribed */
export function PremiumLocked({ title, message }: { title: string; message: string }) {
  const { trialAvailable } = usePremium();
  const location = useLocation();
  return (
    <div className="premium-locked">
      <div className="premium-locked-icon"><Icon name="sparkles" size={30} /></div>
      <h2>{title}</h2>
      <p>{message}</p>
      <Link className="btn btn-primary btn-lg" to={`/premium?next=${encodeURIComponent(location.pathname)}`}>
        {trialAvailable ? "Start your free month" : "Get Premium"}
      </Link>
      {trialAvailable && <p className="fine-print">30 days free, then $4.99/month. Cancel anytime.</p>}
    </div>
  );
}
