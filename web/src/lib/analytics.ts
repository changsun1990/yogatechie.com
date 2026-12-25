import { firebaseConfig } from "../firebaseConfig";

// Google Analytics shows how the site is used, in the property linked to the Firebase project. Nothing loads or
// is collected until a visitor allows it in the notice; the choice is kept in this browser, and the Privacy
// Policy page can change it
const CHOICE_KEY = "yogageek.analytics";

export type AnalyticsChoice = "allowed" | "declined";
type EventParams = Record<string, string | number | boolean>;
type Gtag = (...args: unknown[]) => void;

export function analyticsChoice(): AnalyticsChoice | null {
  try {
    const choice = localStorage.getItem(CHOICE_KEY);
    return choice === "allowed" || choice === "declined" ? choice : null;
  } catch {
    return null;
  }
}

export function setAnalyticsChoice(choice: AnalyticsChoice) {
  try {
    localStorage.setItem(CHOICE_KEY, choice);
  } catch {
    // Without storage the notice simply asks again next visit
  }
}

let gtag: Gtag | undefined;
let userId: string | null = null;
/** The page the tag loaded on, which it counts by itself */
let firstPage: string | undefined;

/**
 * Google's tag, loaded the first time it's used, so visitors who don't allow it never download it. Its settings
 * live in its Tag Manager container, which sends a page view as soon as it loads and ignores the page's own
 * "config", so the page is "set" first. On the local development server, events are only logged
 */
function analytics(): Gtag | null {
  if (analyticsChoice() !== "allowed") return null;
  if (import.meta.env.DEV) return (...args) => console.debug("[YogaGeek] Analytics", ...args);
  if (!gtag) {
    const page = window as unknown as { dataLayer?: unknown[] };
    const dataLayer = (page.dataLayer ??= []);
    // The tag reads each call's arguments object, so this can't be an arrow function
    gtag = function () {
      dataLayer.push(arguments);
    };
    // For understanding the site, never for advertising
    gtag("consent", "default", { analytics_storage: "granted", ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied" });
    firstPage = new URL(location.hash.slice(1) || "/", location.origin).pathname;
    gtag("set", { ...pageFields(firstPage), user_id: userId });
    gtag("js", new Date());
    gtag("config", firebaseConfig.measurementId, { allow_google_signals: false, allow_ad_personalization_signals: false });
    const script = document.createElement("script");
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${firebaseConfig.measurementId}`;
    document.head.append(script);
  }
  return gtag;
}

/** Records something a visitor did, if they've allowed Analytics */
export function track(name: string, params?: EventParams) {
  analytics()?.("event", name, params);
}

/** Ties events to the account (by its ID, never a name or email), so one person on two devices counts once */
export function setAnalyticsUser(uid: string | null) {
  userId = uid;
  analytics()?.("set", { user_id: uid });
}

/** A page view, with the route as the page's path so the reports tell pages apart */
export function trackPage(path: string) {
  const ga = analytics();
  const counted = path === firstPage;
  firstPage = undefined;
  if (!ga || counted) return;
  // Later events belong to this page too
  ga("set", pageFields(path));
  ga("event", "page_view");
}

/** Every page shares the one URL before the #, so the route stands in for the page's path */
function pageFields(path: string) {
  return { page_location: `${location.origin}${path}${location.search}`, page_title: pageTitle(path) };
}

/** A readable name for each kind of page, which the reports list pages by */
function pageTitle(path: string) {
  const [first = "", second] = path.split("/").filter(Boolean);
  switch (first) {
    case "": return "Home";
    case "explore": return "Explore";
    case "poses": return "Pose";
    case "sequences": return second === "guided" ? "Guided creation" : second ? "Sequence editor" : "My Sequences";
    case "practice": return "Practice";
    case "community": return second === "sequences" ? "Community sequence" : second === "posts" ? "Discussion" : "Community";
    case "premium": return "Premium";
    case "profile": return "Profile";
    case "signin": return "Sign in";
    case "signup": return "Sign up";
    case "reset": return "Reset password";
    default: return document.title;
  }
}
