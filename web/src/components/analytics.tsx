import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { useAuth } from "../data/auth";
import { analyticsChoice, isTeamBrowser, setAnalyticsChoice, setAnalyticsUser, track, trackPage, type AnalyticsChoice } from "../lib/analytics";

/** Sends page views once a visitor allows Analytics, and asks them until they've chosen */
export function UsageAnalytics() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const [choice, setChoice] = useState(analyticsChoice);

  // Again when the visitor allows it, so the page they're on counts too
  useEffect(() => setAnalyticsUser(user?.uid ?? null), [user, choice]);
  useEffect(() => trackPage(pathname), [pathname, choice]);

  function choose(next: AnalyticsChoice) {
    setAnalyticsChoice(next);
    setChoice(next);
  }

  if (choice || isTeamBrowser()) return null;
  return (
    <div className="analytics-notice" role="dialog" aria-labelledby="analytics-notice-title">
      <p>
        <strong id="analytics-notice-title">Help improve YogaGeek?</strong>
        We'd like to use Google Analytics to see how the site is used. Nothing is collected unless you allow it. <a href="/privacy.html#usage-data">Privacy Policy</a>
      </p>
      <div className="analytics-notice-actions">
        <button className="btn btn-secondary btn-sm" onClick={() => choose("declined")}>No thanks</button>
        <button className="btn btn-primary btn-sm" onClick={() => choose("allowed")}>Allow</button>
      </div>
    </div>
  );
}

/**
 * What people search the pose library for, once they stop typing, with how many poses it found and how it was
 * understood, so the search can learn the words people use. The same search isn't sent twice in a row
 */
export function useSearchLog(search: string, results: number, meaning: string[], screen: "explore" | "add_pose") {
  const lastSent = useRef("");
  const term = search.trim().toLowerCase().replace(/\s+/g, " ").slice(0, 100);
  const understood = meaning.join(", ").slice(0, 100);
  useEffect(() => {
    if (term.length < 2 || term === lastSent.current) return;
    const timer = setTimeout(() => {
      lastSent.current = term;
      track("search", { search_term: term, results, understood, screen });
    }, 1200);
    return () => clearTimeout(timer);
  }, [term, results, understood, screen]);
}
