import { Link, useLocation } from "react-router-dom";
import { Icon, type IconName } from "./Icon";

/** Links to create an account or sign in that bring people back to this page afterwards */
export function useAccountLinks(next?: string) {
  const location = useLocation();
  const back = encodeURIComponent(next ?? location.pathname + location.search);
  return { signUp: `/signup?next=${back}`, signIn: `/signin?next=${back}` };
}

const FEATURES: Record<"sequences" | "community" | "templates", { icon: IconName; badge: string; title: string; message: string; points: string[]; plan: string }> = {
  sequences: {
    icon: "sequences",
    badge: "Included in Premium",
    title: "Build your own sequences",
    message: "Plan your classes and home practice in YogaGeek, then practice them with guided timers.",
    points: [
      "Build section by section, from warm-up to cool-down",
      "Set how long to hold each pose, and add breath notes and your own cues",
      "Organize sequences into groups, or start from a template",
      "Practice with timers, a calm voice reading cues, and music",
    ],
    plan: "Sequences are part of Premium. Create a free account, then try Premium free for a month.",
  },
  templates: {
    icon: "templates",
    badge: "Free with an account",
    title: "Every template, free to browse",
    message: "Ready-made sequences for every goal, from a quick morning stretch to a full flow.",
    points: [
      "Templates for warm-ups, core, peak poses, winding down and more",
      "Watch a demo of the whole flow before you begin",
      "See every section and pose, and how long it takes",
      "Practice one as it is, or make it your own, with Premium",
    ],
    plan: "Browsing templates is free with an account. Practicing them and making them your own are part of Premium, and your first month is free.",
  },
  community: {
    icon: "community",
    badge: "Discussions free · Sequences in Premium",
    title: "The YogaGeek community",
    message: "Ask questions, share what's working, and practice flows other yogis have built.",
    points: [
      "Join discussions with yogis everywhere",
      "Open, practice, like and save the sequences others share",
      "Share your own sequences",
    ],
    plan: "Discussions are free with an account. Community sequences are part of Premium, and your first month is free.",
  },
};

/** Stands in for a screen that needs an account, saying what it's for */
export function GuestFeature({ feature }: { feature: keyof typeof FEATURES }) {
  const { icon, badge, title, message, points, plan } = FEATURES[feature];
  const links = useAccountLinks();
  return (
    <div className="page">
      <div className="premium-locked guest-feature">
        <div className="premium-locked-icon"><Icon name={icon} size={30} /></div>
        <span className="chip chip-accent"><Icon name="sparkles" size={14} />{badge}</span>
        <h2>{title}</h2>
        <p>{message}</p>
        <ul className="plan-points">
          {points.map((point) => <li key={point}><Icon name="check" size={16} />{point}</li>)}
        </ul>
        <div className="hero-actions center">
          <Link className="btn btn-primary btn-lg" to={links.signUp}>Create a free account</Link>
          <Link className="btn btn-secondary btn-lg" to={links.signIn}>Sign in</Link>
        </div>
        <p className="fine-print">{plan}</p>
      </div>
    </div>
  );
}
