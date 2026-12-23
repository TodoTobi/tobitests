import type { ButtonHTMLAttributes, ReactNode } from "react";
import type { useTobiState, BugItem, AuditScope } from "../hooks/useTobiState";

export type Tobi = ReturnType<typeof useTobiState>;

export function isApiSpecOrTest(specOrName?: string, title?: string): boolean {
  const s = (specOrName || "").toLowerCase();
  const t = (title || "").toLowerCase();
  return (
    s.includes("api") ||
    t.includes("tc-api") ||
    t.includes("get /") ||
    t.includes("post /") ||
    t.includes("put /") ||
    t.includes("delete /") ||
    t.includes("apirequestcontext")
  );
}

export function ScopeSwitcherBar({ tobi, compact = false }: { tobi: Tobi; compact?: boolean }) {
  const activeScope: AuditScope = tobi.auditScope || "fullstack";
  const options: { id: AuditScope; label: string }[] = [
    { id: "frontend", label: "Frontend" },
    { id: "backend", label: "Backend API" },
    { id: "fullstack", label: "Full-Stack" },
  ];
  return (
    <div style={{ display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "nowrap", whiteSpace: "nowrap" }}>
      <div
        data-testid="audit-scope-switcher"
        role="group"
        aria-label="Selector de alcance de auditoría"
        style={{
          display: "inline-flex",
          alignItems: "center",
          background: "var(--surface-secondary)",
          border: "1px solid var(--border)",
          borderRadius: "var(--radius-md)",
          padding: 3,
          gap: 2,
        }}
      >
        {options.map((opt) => {
          const active = activeScope === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              data-testid={`scope-option-${opt.id}`}
              onClick={() => tobi.setAuditScope(opt.id)}
              style={{
                border: active ? "1px solid rgba(110, 162, 255, 0.28)" : "1px solid transparent",
                borderRadius: "var(--radius-sm)",
                padding: compact ? "3px 8px" : "4px 10px",
                fontSize: compact ? 11 : 12,
                fontWeight: active ? 600 : 500,
                cursor: "pointer",
                background: active ? "var(--nav-selected)" : "transparent",
                color: active ? "var(--text)" : "var(--text-secondary)",
                boxShadow: active ? "var(--shadow-sm)" : "none",
                transition: "all 0.15s ease",
              }}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
      <button
        type="button"
        data-testid="reaudit-scope-btn"
        className="button button-secondary button-sm"
        onClick={() => tobi.runLiveAudit(activeScope)}
        title={`Ejecutar o re-auditar alcance ${activeScope.toUpperCase()}`}
        style={{ fontSize: compact ? 11 : 12, padding: compact ? "4px 8px" : "4px 10px", fontWeight: 500 }}
      >
        Re-auditar
      </button>
    </div>
  );
}

/* ==========================================================================
   Icons
   ========================================================================== */
export type IconName =
  | "activity" | "alert" | "arrow" | "bell" | "bug" | "check" | "chevron" | "code" | "copy"
  | "dashboard" | "download" | "eye" | "file" | "help" | "image" | "layers" | "menu" | "play"
  | "pulse" | "search" | "settings" | "spark" | "terminal" | "video" | "x";

export const iconPaths: Record<IconName, ReactNode> = {
  activity: <path d="M4 12h3l2-6 4 12 2-6h5" />,
  alert: <path d="M12 3 2 20h20L12 3Zm0 6v5m0 3h.01" />,
  arrow: <path d="M5 12h14m-5-5 5 5-5 5" />,
  bell: <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" />,
  bug: <><path d="M8 2l1.5 2h5L16 2M9 9h6M8 13H3m18 0h-5M8 17H4m16 0h-4" /><rect x="8" y="4" width="8" height="17" rx="4" /></>,
  check: <path d="m5 12 4 4L19 6" />,
  chevron: <path d="m9 18 6-6-6-6" />,
  code: <path d="m8 9-4 3 4 3m8-6 4 3-4 3m-2-10-4 14" />,
  copy: <><rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15V5a2 2 0 0 1 2-2h8" /></>,
  dashboard: <><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></>,
  download: <path d="M12 3v12m-5-5 5 5 5-5M4 21h16" />,
  eye: <><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12" /><circle cx="12" cy="12" r="2.5" /></>,
  file: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6M8 13h8M8 17h5" /></>,
  help: <><circle cx="12" cy="12" r="9" /><path d="M9.7 9a2.4 2.4 0 1 1 3.6 2.1c-.8.4-1.3 1-1.3 1.9m0 4h.01" /></>,
  image: <><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="1.6" /><path d="m21 16-5-5-9 9" /></>,
  layers: <path d="m12 2 9 5-9 5-9-5 9-5Zm-9 10 9 5 9-5M3 17l9 5 9-5" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  play: <path d="m8 5 11 7-11 7V5Z" />,
  pulse: <path d="M3 12h4l2-6 4 12 2-6h6" />,
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-2.8 2.8-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6v.2h-4V21a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1L4.2 17l.1-.1a1.7 1.7 0 0 0 .3-1.9A1.7 1.7 0 0 0 3 14H2.8v-4H3a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9L4.2 7 7 4.2l.1.1a1.7 1.7 0 0 0 1.9.3A1.7 1.7 0 0 0 10 3v-.2h4V3a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1L19.8 7l-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.6 1h.2v4H21a1.7 1.7 0 0 0-1.6 1Z" /></>,
  spark: <path d="m12 2 1.4 5.1L18 10l-4.6 2.9L12 18l-1.4-5.1L6 10l4.6-2.9L12 2Zm7 14 .6 2.2L22 19.5l-2.4 1.3L19 23l-.6-2.2-2.4-1.3 2.4-1.3L19 16ZM4.5 3l.7 2.3L7.5 6.5 5.2 7.7 4.5 10l-.7-2.3-2.3-1.2 2.3-1.2L4.5 3Z" />,
  terminal: <path d="m4 6 5 5-5 5m7 0h9" />,
  video: <><rect x="3" y="6" width="13" height="12" rx="2" /><path d="m16 10 5-3v10l-5-3" /></>,
  x: <path d="M6 6l12 12M18 6 6 18" />,
};

export function Icon({ name, size = "md" }: { name: IconName; size?: "sm" | "md" | "lg" }) {
  return (
    <svg className={`icon icon-${size}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {iconPaths[name]}
    </svg>
  );
}

/* ==========================================================================
   Shared primitives (OfficeView receives these as props: keep signatures)
   ========================================================================== */
export function Logo({ compact = false, projectName }: { compact?: boolean; projectName?: string }) {
  const isCustom = projectName && projectName.toLowerCase() !== "tobitests" && !projectName.toLowerCase().includes("self-audit");
  const label = projectName || "TobiTests";
  return (
    <div className="logo" aria-label={label}>
      <span className="logo-mark"><span /><span /><span /></span>
      {!compact && (
        <span className="logo-word">
          {isCustom ? (
            <span>{projectName}</span>
          ) : (
            <>Tobi<span>Tests</span></>
          )}
        </span>
      )}
    </div>
  );
}

export type ButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onClick"> & {
  variant?: "primary" | "secondary" | "ghost" | "icon";
  icon?: IconName;
  label?: string;
  small?: boolean;
  onClick?: (e: any) => void;
};

export function Button({ children, variant = "primary", icon, className = "", label, small, type = "button", ...rest }: ButtonProps) {
  return (
    <button type={type} className={`button button-${variant} ${small ? "button-sm" : ""} ${className}`} aria-label={label} {...rest}>
      {children}
      {icon && <Icon name={icon} size="sm" />}
    </button>
  );
}

export type Tone = "neutral" | "success" | "warning" | "danger" | "agent" | "info";

export function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: Tone }) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}

export function StatusBadge({ status }: { status: string }) {
  const tones: Record<string, Tone> = {
    Passed: "success", Validated: "success", Completed: "success",
    Failed: "danger",
    Running: "agent", Working: "agent", working: "agent",
    Inconclusive: "warning", Confirmed: "danger",
  };
  const tone = tones[status] || "neutral";
  const icon: IconName | null = tone === "success" ? "check" : tone === "danger" ? "x" : null;
  return <Badge tone={tone}>{icon ? <Icon name={icon} size="sm" /> : <span className="status-dot" />}{status}</Badge>;
}

export function PageHeading({ title, subtitle, children }: { title: string; subtitle?: string; children?: ReactNode }) {
  return (
    <div className="workspace-heading">
      <div>
        <h1 className="heading-lg">{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      <div>{children}</div>
    </div>
  );
}

export function SearchField({ placeholder = "Buscar", value, onChange }: { placeholder?: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="search-field">
      <Icon name="search" size="sm" />
      <input placeholder={placeholder} aria-label={placeholder} value={value} onChange={(e) => onChange(e.target.value)} />
      {value ? (
        <button type="button" className="button button-icon button-sm" style={{ width: 22, minHeight: 22 }} aria-label="Limpiar búsqueda" onClick={() => onChange("")}><Icon name="x" size="sm" /></button>
      ) : (
        <kbd className="kbd" style={{ fontSize: 10, padding: "2px 5px", pointerEvents: "none" }}>⌘K</kbd>
      )}
    </label>
  );
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { id: T; label: string; count?: number }[] }) {
  return (
    <div className="tabs" role="tablist">
      {items.map((it) => (
        <button key={it.id} type="button" role="tab" aria-selected={value === it.id} className={`tab ${value === it.id ? "active" : ""}`} onClick={() => onChange(it.id)}>
          {it.label}{it.count !== undefined && <span className="count">{it.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Stat({ label, value, meta, tone }: { label: string; value: string; meta: string; tone?: "danger" | "warning" | "success" }) {
  return (
    <div className={`stat ${tone || ""}`}>
      <span className="label">{label}</span>
      <span className="stat-value">{value}</span>
      <small>{meta}</small>
    </div>
  );
}

/* ---------- data helpers ---------- */
export interface Diagnostic {
  observedFact?: string;
  whiteBoxHypothesis?: string;
  reproductionSpec?: string;
  affectedFile?: string;
  recommendedFix?: string;
  impact?: string;
}
export type BugWithDiag = BugItem & { diagnostic?: Diagnostic };
export const diagOf = (b: BugItem): Diagnostic => (b as BugWithDiag).diagnostic || {};
export const severityTone = (s: string): Tone => (s === "Critical" || s === "High" ? "danger" : "warning");

export interface StepItem { step?: number; action: string; target: string; status: string; duration: string; expected?: string; actual?: string }
export interface TestItem { name: string; spec: string; status: string; duration: string; screenshot?: string; videoUrl?: string; steps?: StepItem[] }

export function Severity({ value }: { value: string }) {
  return <span className={`severity ${value.toLowerCase()}`}><i />{value}</span>;
}

export const PIPELINE_STEPS: { step: number; label: string; short: string }[] = [
  { step: 1, label: "Bootstrap", short: "Stack & Puertos" },
  { step: 2, label: "Deep Audit", short: "Crawler & CDP" },
  { step: 3, label: "PRD Truth", short: "Rutas y Scope" },
  { step: 4, label: "Test Matrix", short: "Casos P0-P2" },
  { step: 5, label: "Spec Synth", short: "Playwright" },
  { step: 6, label: "Ejecución", short: "UI + API Runs" },
  { step: 7, label: "Triaje 3-Oráculos", short: "Causa Raíz" },
  { step: 8, label: "Auto-Heal & MCP", short: "Digest <4KB" },
];

export function FailureCategoryBadge({ category }: { category: string }) {
  const norm = (category || "PRODUCT_BUG").toUpperCase();
  const cls = norm === "SELECTOR_FRAGILITY" ? "selector-fragility" : norm === "ENV_DRIFT" ? "env-drift" : "product-bug";
  const label =
    norm === "SELECTOR_FRAGILITY"
      ? "Selector Frágil"
      : norm === "ENV_DRIFT"
      ? "Entorno / Red"
      : "Bug de Producto";
  return <span className={`failure-pill ${cls}`}>{label}</span>;
}

export function PipelineStepperRail({ tobi, onOpenDigest }: { tobi: Tobi; onOpenDigest: () => void }) {
  const hasRuns = (tobi.state.runs || []).length > 0;
  const rawStep = tobi.antigravityLive?.currentPipelineStep;
  const activeStep = rawStep ? Math.min(8, Math.max(1, rawStep)) : hasRuns ? 8 : 1;
  const stepName = tobi.antigravityLive?.pipelineStepName || (hasRuns ? "Auto-Heal & Agent Digest (<4KB)" : "Listo para Bootstrap");

  return (
    <section className="panel ts-pipeline-panel" aria-label="Pipeline autónomo de 8 pasos">
      <div className="panel-head" style={{ flexWrap: "wrap", gap: 10 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <h2 className="heading-sm">Pipeline Autónomo QA (8 Pasos)</h2>
          <Badge tone="agent">Paso {activeStep}/8 · {stepName}</Badge>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <Button variant="secondary" small onClick={onOpenDigest}>
            <Icon name="terminal" size="sm" />
            Agent Digest (&lt;4KB)
          </Button>
          <Button
            variant="secondary"
            small
            disabled={tobi.isHealing}
            onClick={() => tobi.triggerSelfHeal(true)}
          >
            <Icon name="spark" size="sm" />
            {tobi.isHealing ? "Curando..." : "Auto-Heal Selectores"}
          </Button>
        </div>
      </div>
      <div className="ts-pipeline-rail">
        {PIPELINE_STEPS.map((st) => {
          const stateCls = st.step < activeStep ? "done" : st.step === activeStep ? "current" : "pending";
          return (
            <div className={`ts-pipeline-step ${stateCls}`} key={st.step}>
              <span className="ts-step-num">{st.step < activeStep ? "✓" : st.step}</span>
              <div>
                <strong>{st.label}</strong>
                <small>{st.short}</small>
              </div>
            </div>
          );
        })}
      </div>
      {tobi.lastHealResult && (
        <div className="panel-foot" style={{ background: "var(--sky-surface)", color: "var(--text)" }}>
          <span><strong>Self-Healing MCP:</strong> {tobi.lastHealResult.message}</span>
          <span className="mono t-muted">tobitests_heal_selectors</span>
        </div>
      )}
    </section>
  );
}

/* ==========================================================================
   Navigation
   ========================================================================== */
export type AppView =
  | "landing" | "dashboard" | "journey" | "test-runs" | "run-detail" | "live-run" | "bug-tracker" | "bug-detail"
  | "diagnostic" | "office" | "specs" | "suites" | "integrations" | "settings";

export type NavItem = { label: string; view: AppView; icon: IconName };
export const navGroups: { title: string; items: NavItem[] }[] = [
  {
    title: "Operaciones", items: [
      { label: "Dashboard", view: "dashboard", icon: "dashboard" },
      { label: "Mapa de Flujos", view: "journey", icon: "activity" },
      { label: "Test Runs", view: "test-runs", icon: "play" },
      { label: "Live Run", view: "live-run", icon: "pulse" },
      { label: "Suites", view: "suites", icon: "layers" },
    ]
  },
  {
    title: "Calidad y Agentes", items: [
      { label: "Bug Tracker", view: "bug-tracker", icon: "bug" },
      { label: "La Oficina", view: "office", icon: "spark" },
      { label: "Test Specs", view: "specs", icon: "file" },
    ]
  },
];
export const settingsItem: NavItem = { label: "Settings", view: "settings", icon: "settings" };

export function resolveActiveNavLabel(view: AppView): string {
  switch (view) {
    case "dashboard": return "Dashboard";
    case "journey": return "Mapa de Flujos";
    case "test-runs":
    case "run-detail": return "Test Runs";
    case "live-run": return "Live Run";
    case "bug-tracker":
    case "bug-detail":
    case "diagnostic": return "Bug Tracker";
    case "office": return "La Oficina";
    case "specs": return "Test Specs";
    case "suites": return "Suites";
    case "integrations":
    case "settings": return "Settings";
    default: return "Dashboard";
  }
}

/* ==========================================================================
   Shared tables & lists
   ========================================================================== */
export function RunsTable({ tobi, onOpen }: { tobi: Tobi; onOpen: (runId: string) => void }) {
  const { runs } = tobi.state;
  return (
    <div className="table-wrap">
      <table className="table">
        <thead><tr><th>Run</th><th className="col-main">Suite</th><th>Estado</th><th>Resultado</th><th className="num">Duración</th><th>Fecha</th><th /></tr></thead>
        <tbody>
          {runs.map((run) => (
            <tr key={run.id} className="clickable" onClick={() => onOpen(run.id)}>
              <td className="nowrap"><strong>{run.id}</strong></td>
              <td className="col-main"><div className="cell-title"><strong>{run.suite}</strong><small>{run.branch} · {run.commit}</small></div></td>
              <td><StatusBadge status={run.status} /></td>
              <td><span className="t-success">{run.passed} ok</span>{run.failed > 0 && <> <span className="t-muted">/</span> <span className="t-danger">{run.failed} falló</span></>}</td>
              <td className="num">{run.duration}</td>
              <td>{run.date}</td>
              <td className="cell-end"><Icon name="chevron" size="sm" /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function LogList({ logs = [], compact = false }: { logs?: Tobi["state"]["liveRun"]["telemetryLogs"]; compact?: boolean }) {
  const tone = (l: string): Tone => (l === "SUCCESS" ? "success" : l === "WARN" ? "warning" : l === "ACTION" ? "agent" : "info");
  if (logs.length === 0) return <div className="empty"><strong>Sin eventos</strong><span>No hay eventos para este filtro.</span></div>;
  return (
    <div className="log-list">
      {logs.map((log, i) => (
        <div className="log-row" key={i} style={compact ? { gridTemplateColumns: "84px minmax(0,1fr)" } : undefined}>
          <span className="log-time">{log.time}</span>
          {!compact && <Badge tone={tone(log.level)}>{log.level}</Badge>}
          <span className="log-msg">{log.message}<small>{log.source}</small></span>
        </div>
      ))}
    </div>
  );
}

export function resolveSuiteOptions(tobi: Tobi, tests: TestItem[]): [string, string][] {
  const suites = tobi.state.suites || [];
  const seen = new Map<string, string>();
  for (const s of suites) {
    if (s.specFile && !seen.has(s.specFile)) {
      const cleanName = s.name.replace(/^Suite\s+\d+:\s*/i, "").trim();
      seen.set(s.specFile, cleanName || s.specFile);
    }
  }
  for (const t of tests) {
    if (t.spec && !seen.has(t.spec)) {
      seen.set(t.spec, t.spec.replace(/\.spec\.ts$/i, ""));
    }
  }
  if (tobi.state.specs && tobi.state.specs.length > 0) {
    for (const sp of tobi.state.specs) {
      if (sp.name && !seen.has(sp.name)) {
        seen.set(sp.name, sp.domain || sp.name.replace(/\.spec\.ts$/i, ""));
      }
    }
  }
  if (seen.size > 0) {
    return Array.from(seen.entries());
  }

  const proj = tobi.activeProjectId;
  const cleanSlug = proj.replace(/^custom-/, "");
  if (cleanSlug === "tobitests" || cleanSlug === "tobi") {
    return [
      ["tobi-office-agents.spec.ts", "Office Agents & Simulación"],
      ["tobi-journey-map.spec.ts", "Journey Map & Grafo"],
      ["tobi-evidence-integrity.spec.ts", "Integridad de Evidencias"],
    ];
  }
  return [
    [`${cleanSlug}.spec.ts`, `${tobi.state.project.name || cleanSlug} Suite Principal`],
  ];
}

export function StepList({ steps }: { steps: StepItem[] }) {
  return (
    <div className="steps">
      {steps.map((s, i) => {
        const ok = s.status === "Passed";
        const kind = s.action === "Assert" ? "assert" : s.action === "Click" ? "click" : "";
        return (
          <div className={`step-row ${ok ? "" : "failed"}`} key={i}>
            <span className={`test-state ${ok ? "passed" : "failed"}`}><Icon name={ok ? "check" : "x"} size="sm" /></span>
            <span className={`action-tag ${kind}`}>{s.action}</span>
            <code title={s.target}>{s.target}</code>
            <span className="dur">{s.duration}</span>
          </div>
        );
      })}
    </div>
  );
}
