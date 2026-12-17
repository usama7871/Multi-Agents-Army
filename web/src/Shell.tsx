import { useEffect, useState, type ReactNode } from "react";
import { api, errorText } from "./api";
import { AccountPage } from "./Account";
import { Brand } from "./Brand";
import { DashboardPage } from "./Dashboard";
import { initials } from "./format";
import { HistoryPage } from "./History";
import { navigate, useRoute } from "./router";
import { RunPage } from "./RunPage";
import { SettingsPage } from "./Settings";
import type { User } from "./types";
import { Badge, Button, Icon, type IconName } from "./ui";

interface NavItem {
  id: string;
  label: string;
  icon: IconName;
}

const NAV: readonly NavItem[] = [
  { id: "dashboard", label: "Dashboard", icon: "dashboard" },
  { id: "run", label: "New run", icon: "bolt" },
  { id: "history", label: "History", icon: "history" },
  { id: "settings", label: "Settings", icon: "settings" },
  { id: "account", label: "Account", icon: "user" },
];

const PAGE_META: Record<string, { title: string; subtitle: string }> = {
  dashboard: { title: "Mission control", subtitle: "Your agent team at a glance" },
  run: { title: "Run a task", subtitle: "Plan, research, draft, critique — with live progress" },
  history: { title: "Run history", subtitle: "Every completed run, logged on disk" },
  settings: { title: "Settings", subtitle: "Provider, models, keys and cost controls" },
  account: { title: "Account", subtitle: "Profile, password and session" },
};

const FALLBACK_META = { title: "Mission control", subtitle: "Your agent team at a glance" };
const RUN_DETAIL_META = {
  title: "Run detail",
  subtitle: "Live progress and the full report",
};

export function Shell({
  user,
  onUserUpdated,
  onSignedOut,
}: {
  user: User;
  onUserUpdated: (user: User) => void;
  onSignedOut: () => void;
}): ReactNode {
  const route = useRoute();
  const meta =
    route.param && (route.page === "run" || route.page === "history")
      ? RUN_DETAIL_META
      : (PAGE_META[route.page] ?? FALLBACK_META);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [route.page, route.param]);

  const signOut = async (): Promise<void> => {
    setSigningOut(true);
    setSignOutError(null);
    try {
      await api.logout();
      onSignedOut();
    } catch (failure) {
      setSignOutError(errorText(failure));
    } finally {
      setSigningOut(false);
    }
  };

  const activeId = PAGE_META[route.page] ? route.page : "dashboard";

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="sidebar-top">
          <Brand compact />
          <Badge tone="muted" dot>
            local
          </Badge>
        </div>

        <nav className="nav" aria-label="Main">
          {NAV.map((item) => {
            const active = activeId === item.id || (item.id === "dashboard" && route.page === "dashboard");
            return (
              <button
                key={item.id}
                type="button"
                className={active ? "nav-item is-active" : "nav-item"}
                title={item.label}
                aria-label={item.label}
                onClick={() => navigate(item.id)}
              >
                <Icon name={item.icon} size={18} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="sidebar-note">
          <span className="sidebar-note-title">Cost guardrails</span>
          <p>Early stop at the critic threshold, 1 revision by default, max 9 calls per task.</p>
        </div>

        <div className="sidebar-user">
          <span className="avatar">{initials(user.name)}</span>
          <div className="sidebar-user-copy">
            <strong>{user.name}</strong>
            <span>{user.email}</span>
          </div>
          <button
            type="button"
            className="icon-btn"
            title="Sign out"
            aria-label="Sign out"
            onClick={() => void signOut()}
            disabled={signingOut}
          >
            <Icon name="logout" size={17} />
          </button>
        </div>
        {signOutError && <p className="sidebar-error">{signOutError}</p>}
      </aside>

      <div className="main">
        <header className="topbar">
          <div className="topbar-title">
            <h1>{meta.title}</h1>
            <p>{meta.subtitle}</p>
          </div>
          <div className="topbar-actions">
            <span className="top-pill">
              <Icon name="lock" size={13} /> 127.0.0.1
            </span>
            {route.page !== "run" && (
              <Button size="sm" variant="primary" icon="bolt" onClick={() => navigate("run")}>
                New run
              </Button>
            )}
          </div>
        </header>

        <main className="content">
          {route.page === "run" ? (
            <RunPage runId={route.param || null} navigate={navigate} />
          ) : route.page === "history" ? (
            <HistoryPage file={route.param || null} navigate={navigate} />
          ) : route.page === "settings" ? (
            <SettingsPage />
          ) : route.page === "account" ? (
            <AccountPage user={user} onUpdated={onUserUpdated} onSignedOut={onSignedOut} />
          ) : (
            <DashboardPage navigate={navigate} />
          )}
        </main>
      </div>
    </div>
  );
}
