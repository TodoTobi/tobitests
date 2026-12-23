import { useState } from "react";
import { useTobiState } from "./hooks/useTobiState";
import { JourneyCanvas } from "./components/JourneyCanvas";
import { TestDetailModal, type TestCaseItem } from "./components/TestDetailModal";
import { ErrorBoundary } from "./components/ErrorBoundary";
import type { AppView, Tobi } from "./views/shared";
import { DashboardPage, LiveRunPage, RunDetailPage, TestRunsPage } from "./views/RunViews";
import { BugDetailPage, BugTrackerPage } from "./views/BugViews";
import { IntegrationsPage, OfficePage, SettingsPage, SpecsPage, SuitesPage } from "./views/WorkspaceViews";
import { AddProjectModal, AgentDigestModal, AppHeader, Landing, NotificationPanel, Sidebar } from "./views/ShellModals";

export type { AppView };
export { RunDetailPage, BugDetailPage, SuitesPage };

function Operations({ view, navigate, onHome, tobi }: { view: AppView; navigate: (v: AppView) => void; onHome: () => void; tobi: Tobi }) {
  const [compact, setCompact] = useState<boolean>(() => {
    try {
      return typeof window !== "undefined" && window.localStorage?.getItem("tobi.sidebar.compact") === "1";
    } catch {
      return false;
    }
  });
  const [mobileNav, setMobileNav] = useState(false);
  const [notifications, setNotifications] = useState(false);
  const [digestOpen, setDigestOpen] = useState(false);
  const [activeBugId, setActiveBugId] = useState("BUG-01");
  const [activeRunId, setActiveRunId] = useState<string | undefined>(undefined);
  const [inspectedTest, setInspectedTest] = useState<TestCaseItem | null>(null);
  const [isAddProjectOpen, setIsAddProjectOpen] = useState(false);

  const toggleCompact = () => {
    const next = !compact;
    setCompact(next);
    try {
      if (typeof window !== "undefined") {
        window.localStorage?.setItem("tobi.sidebar.compact", next ? "1" : "0");
      }
    } catch {}
  };

  const go = (v: AppView) => { navigate(v); setMobileNav(false); };
  const labels: Record<AppView, string> = {
    landing: "Portada", dashboard: "Dashboard", journey: "Mapa de Flujos E2E", "test-runs": "Test Runs", "run-detail": `Run ${activeRunId || tobi.state.runs[0]?.id || ""}`,
    "live-run": "Live Run", "bug-tracker": "Bug Tracker", "bug-detail": activeBugId, diagnostic: "Diagnostic Studio",
    office: "La Oficina", specs: "Test Specs", suites: "Suites", integrations: "Integraciones", settings: "Settings",
  };

  const content =
    view === "dashboard" ? <DashboardPage navigate={go} tobi={tobi} onSelectBug={setActiveBugId} onSelectRun={setActiveRunId} onOpenDigest={() => setDigestOpen(true)} /> :
      view === "journey" ? <JourneyCanvas tobi={tobi} antigravityLive={tobi.antigravityLive} navigate={go} onInspectTest={setInspectedTest} /> :
        view === "test-runs" ? <TestRunsPage navigate={go} tobi={tobi} onSelectRun={setActiveRunId} /> :
          view === "run-detail" ? <RunDetailPage navigate={go} tobi={tobi} selectedRunId={activeRunId} onInspectTest={setInspectedTest} onSelectBug={setActiveBugId} /> :
            view === "live-run" ? <LiveRunPage tobi={tobi} /> :
              view === "bug-tracker" ? <BugTrackerPage navigate={go} tobi={tobi} onSelectBug={setActiveBugId} /> :
                view === "bug-detail" || view === "diagnostic" ? <BugDetailPage navigate={go} tobi={tobi} selectedBugId={activeBugId} /> :
                  view === "office" ? <OfficePage navigate={go} tobi={tobi} /> :
                    view === "specs" ? <SpecsPage navigate={go} tobi={tobi} /> :
                      view === "suites" ? <SuitesPage navigate={go} tobi={tobi} onInspectTest={setInspectedTest} /> :
                        view === "integrations" ? <IntegrationsPage tobi={tobi} /> :
                          <SettingsPage tobi={tobi} />;

  return (
    <div className="app">
      <div className={mobileNav ? "mobile-overlay show" : "mobile-overlay"} onClick={() => setMobileNav(false)} />
      <div className={mobileNav ? "sidebar-mobile open" : "sidebar-mobile"}>
        <Sidebar
          compact={false}
          activeView={view}
          onCompact={() => setMobileNav(false)}
          onHome={onHome}
          onNavigate={go}
          tobi={tobi}
          onOpenAddProject={() => setIsAddProjectOpen(true)}
        />
      </div>
      <Sidebar
        compact={compact}
        activeView={view}
        onCompact={toggleCompact}
        onHome={onHome}
        onNavigate={go}
        tobi={tobi}
        onOpenAddProject={() => setIsAddProjectOpen(true)}
      />
      <div className="app-main">
        <AppHeader
          title={labels[view]}
          onMenu={() => setMobileNav(true)}
          onNotifications={() => setNotifications(true)}
          onLive={() => go("live-run")}
          tobi={tobi}
          onOpenAddProject={() => setIsAddProjectOpen(true)}
        />
        <main className="workspace">
          <ErrorBoundary key={view} fallbackTitle={`Error aislado en ${labels[view] || view}`}>
            {content}
          </ErrorBoundary>
        </main>
      </div>
      <NotificationPanel open={notifications} onClose={() => setNotifications(false)} navigate={go} tobi={tobi} />
      <TestDetailModal
        test={inspectedTest}
        runs={tobi.state.runs}
        projectUrl={tobi.state.project.url}
        projectSlug={tobi.activeProjectId}
        bugs={tobi.state.bugs}
        auditScope={tobi.auditScope}
        onClose={() => setInspectedTest(null)}
        onTriggerSelfHeal={() => tobi.triggerSelfHeal(true)}
        onCreateBug={(t) => {
          const bugMatch = tobi.state.bugs.find((b) => (t?.name && t.name.includes(b.id)) || (t?.spec?.includes("office") && b.id === "BUG-01"));
          if (bugMatch) {
            setActiveBugId(bugMatch.id);
          } else {
            setActiveBugId("BUG-01");
          }
          setInspectedTest(null);
          go("bug-detail");
        }}
        onRunTest={(_passedTest) => {
          tobi.runLiveAudit(tobi.auditScope);
        }}
      />
      <AgentDigestModal
        open={digestOpen}
        onClose={() => setDigestOpen(false)}
        tobi={tobi}
      />
      <AddProjectModal
        open={isAddProjectOpen}
        onClose={() => setIsAddProjectOpen(false)}
        tobi={tobi}
        onNavigate={go}
      />
    </div>
  );
}

export default function App() {
  const [view, setView] = useState<AppView>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const urlView = params.get("view");
      if (urlView && ["dashboard", "journey", "test-runs", "run-detail", "live-run", "bug-tracker", "bug-detail", "office", "specs", "suites", "integrations", "settings"].includes(urlView)) {
        return urlView as AppView;
      }
      const saved = localStorage.getItem("tobitests_current_view");
      if (saved && ["dashboard", "journey", "test-runs", "run-detail", "live-run", "bug-tracker", "bug-detail", "office", "specs", "suites", "integrations", "settings"].includes(saved)) {
        return saved as AppView;
      }
    } catch (e) {}
    return "dashboard";
  });
  const tobi = useTobiState();

  const handleNavigate = (v: AppView) => {
    setView(v);
    try {
      localStorage.setItem("tobitests_current_view", v);
      const url = new URL(window.location.href);
      url.searchParams.set("view", v);
      window.history.replaceState(null, "", url.toString());
    } catch (e) {}
  };

  if (view === "landing") return <Landing openDashboard={() => handleNavigate("dashboard")} openOffice={() => handleNavigate("office")} tobi={tobi} />;
  return <Operations view={view} navigate={handleNavigate} onHome={() => handleNavigate("landing")} tobi={tobi} />;
}
