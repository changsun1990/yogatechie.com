import type { CSSProperties, ReactNode } from "react";
import { NavLink, Outlet, Link, matchPath, useLocation } from "react-router-dom";
import { useAuth } from "../data/auth";
import { useData } from "../data/store";
import { useAccountLinks } from "./guest";
import { Avatar } from "./ui";
import { Icon, Logo, type IconName } from "./Icon";

const TABS: { to: string; label: string; icon: IconName; end?: boolean }[] = [
  { to: "/", label: "Home", icon: "home", end: true },
  { to: "/explore", label: "Explore", icon: "explore" },
  { to: "/templates", label: "Templates", icon: "templates" },
  { to: "/sequences", label: "My Sequences", icon: "sequences" },
  { to: "/community", label: "Community", icon: "community" },
  { to: "/profile", label: "Profile", icon: "profile" },
];

/** Sidebar on wide screens, tab bar along the bottom on phones, like the app */
export function Layout() {
  const { user, displayName } = useAuth();
  const { isPremium, billing } = useData();
  const links = useAccountLinks();
  // Guests have no profile yet; the last tab signs in instead (in the sidebar, it comes after the iPhone app)
  const signIn: (typeof TABS)[number] = { to: links.signIn, label: "Sign in", icon: "profile" };
  const tabs = user ? TABS : [...TABS.filter((tab) => tab.to !== "/profile"), signIn];
  // The tab bar's sage pill glides to the open tab, as in the app
  const { pathname } = useLocation();
  const activeTab = tabs.findIndex((tab) => matchPath({ path: tab.to.split("?")[0], end: tab.end ?? false }, pathname));
  const sidebarLink = (tab: (typeof TABS)[number]) => (
    <NavLink key={tab.to} to={tab.to} end={tab.end} className={({ isActive }) => `sidebar-link ${isActive ? "active" : ""}`}>
      <Icon name={tab.icon} />
      {tab.label}
    </NavLink>
  );

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Link className="brand" to="/">
          <Logo size={34} />
          <span>YogaGeek</span>
        </Link>
        <nav className="sidebar-nav">
          {(user ? tabs : tabs.filter((tab) => tab !== signIn)).map(sidebarLink)}
          <a className="sidebar-link sidebar-iphone" href="/iphone.html">
            <Icon name="phone" />
            iPhone app
            <span className="soon-badge">Coming soon</span>
          </a>
          {!user && sidebarLink(signIn)}
        </nav>
        <div className="sidebar-footer">
          {!user ? (
            <div className="sidebar-guest">
              <strong>New to YogaGeek?</strong>
              <span>A free account opens every pose and every template.</span>
              <Link className="btn btn-primary btn-sm btn-block" to={links.signUp}>Create free account</Link>
            </div>
          ) : isPremium ? (
            <div className="sidebar-premium active">
              <Icon name="sparkles" />
              <div>
                <strong>Premium</strong>
                <span>{billing.beta ? "Beta access" : billing.status === "trialing" ? "Free month" : "Active"}</span>
              </div>
            </div>
          ) : (
            <Link to="/premium" className="sidebar-premium">
              <Icon name="sparkles" />
              <div>
                <strong>{billing.trialUsed ? "Get Premium" : "Try Premium free"}</strong>
                <span>Build and share sequences</span>
              </div>
            </Link>
          )}
          {user && (
            <NavLink to="/profile" className="sidebar-user">
              <Avatar name={displayName || "Yogi"} size={34} />
              <span>{displayName || "Your profile"}</span>
            </NavLink>
          )}
        </div>
      </aside>

      <main className="main">
        <Outlet />
      </main>

      <nav className="tab-bar" style={{ "--tabs": tabs.length, "--active-tab": activeTab } as CSSProperties}>
        {activeTab >= 0 && <span className="tab-pill" aria-hidden="true" />}
        {tabs.map((tab) => (
          <NavLink key={tab.to} to={tab.to} end={tab.end} className={({ isActive }) => `tab ${isActive ? "active" : ""}`}>
            <Icon name={tab.icon} size={22} />
            <span>{tab.label === "My Sequences" ? "Sequences" : tab.label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

/** Page title row with optional actions on the right */
export function PageHeader({ title, subtitle, actions, back }: { title: string; subtitle?: string; actions?: ReactNode; back?: { to: string; label: string } }) {
  return (
    <header className="page-header">
      {back && (
        <Link className="back-link" to={back.to}><Icon name="chevronLeft" size={18} />{back.label}</Link>
      )}
      <div className="page-header-row">
        <div>
          <h1>{title}</h1>
          {subtitle && <p className="page-subtitle">{subtitle}</p>}
        </div>
        {actions && <div className="page-actions">{actions}</div>}
      </div>
    </header>
  );
}
