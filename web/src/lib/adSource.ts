import { Timestamp } from "firebase/firestore";

// Which ad or tagged link brought a visitor, from the utm_ tags on the address they arrived at. It's kept in this
// browser for 30 days and saved with the account if they sign up, so sign-ups and Premium can be counted per ad
// even for visitors who don't allow Google Analytics. Nothing else about the visit is kept
const KEY = "yogageek.adSource";
const KEEP_DAYS = 30;
const FIELDS = ["source", "medium", "campaign", "content", "term"] as const;

type Tags = Partial<Record<(typeof FIELDS)[number], string>>;
interface Stored extends Tags {
  landedAt: number;
}

/** Called as the app opens; a newer tagged link replaces an older one */
export function rememberAdSource() {
  const params = new URLSearchParams(location.search);
  if (!params.get("utm_source")) return;
  const stored: Stored = { landedAt: Date.now() };
  for (const field of FIELDS) {
    const value = params.get(`utm_${field}`)?.trim();
    if (value) stored[field] = value.slice(0, 100);
  }
  try {
    localStorage.setItem(KEY, JSON.stringify(stored));
  } catch {
    // Without storage, a sign-up from this visit just isn't tied to the ad
  }
}

/** The tags to save with a new account, if a tagged link brought this browser here in the last 30 days */
export function adSourceForSignup(): (Tags & { landedAt: Timestamp }) | undefined {
  try {
    const stored = JSON.parse(localStorage.getItem(KEY) ?? "null") as Stored | null;
    if (!stored?.source || !(Date.now() - stored.landedAt < KEEP_DAYS * 86_400_000)) return undefined;
    const tags: Tags = {};
    for (const field of FIELDS) if (typeof stored[field] === "string") tags[field] = stored[field];
    return { ...tags, landedAt: Timestamp.fromMillis(stored.landedAt) };
  } catch {
    return undefined;
  }
}

/** The browser's time zone, as in "America/Chicago", saved with a new account to tell roughly where sign-ups come from */
export function timeZoneForSignup(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
}
