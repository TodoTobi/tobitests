import { useState, type CSSProperties } from "react";
import { inferFailureCategory, inferHealingCandidate } from "../hooks/useTobiState";
import {
  type AppView,
  type StepItem,
  type TestItem,
  type Tobi,
  Badge,
  Button,
  FailureCategoryBadge,
  Icon,
  LogList,
  PageHeading,
  PipelineStepperRail,
  RunsTable,
  SearchField,
  Stat,
  StatusBadge,
  StepList,
  Tabs,
  diagOf,
  isApiSpecOrTest,
  resolveSuiteOptions,
  severityTone,
} from "./shared";

/* ==========================================================================
   Dashboard
   ========================================================================== */
export function DashboardPage({
  navigate,
  tobi,
  onSelectBug,
  onSelectRun,
  onOpenDigest,
}: {
  navigate: (v: AppView) => void;
  tobi: Tobi;
  onSelectBug: (id: string) => void;
  onSelectRun: (runId: string) => void;
  onOpenDigest: () => void;
}) {
  const { project, metrics, runs, officeAgents, bugs, liveRun } = tobi.state;
  const run = runs[0];
  const working = (officeAgents || []).filter((a) => a.status === "working").length;
  const activeScope = tobi.auditScope || "fullstack";
  const allTests = (run?.tests || []) as unknown as TestItem[];
  const scopedTests = allTests.filter((t) => {
    if (activeScope === "frontend") return !isApiSpecOrTest(t.spec, t.name);
    if (activeScope === "backend") return isApiSpecOrTest(t.spec, t.name);
    return true;
  });

  const numericRate = (() => {
    const parsed = parseFloat(String(metrics.passRate || "0").replace("%", ""));
    if (!Number.isNaN(parsed) && parsed > 0) return Math.min(100, Math.round(parsed));
    if (run && run.total > 0) return Math.round((run.passed / run.total) * 100);
    return 0;
  })();
  const productBugCount = bugs.filter((b) => inferFailureCategory(b) === "PRODUCT_BUG" && b.status !== "Resolved").length;
  const selectorFragileCount = bugs.filter((b) => inferFailureCategory(b) === "SELECTOR_FRAGILITY" && b.status !== "Resolved").length;
  const envDriftCount = bugs.filter((b) => inferFailureCategory(b) === "ENV_DRIFT" && b.status !== "Resolved").length;
  const autoResolvedCount = bugs.filter((b) => b.autoResolved || b.status === "Resolved").length;
  const digestCount = tobi.agentDigest?.actionableBugs?.length ?? bugs.filter((b) => b.status !== "Resolved").length;

  return <>
    <PageHeading title="Dashboard" subtitle={`${project.name} · Rama ${project.branch} · Alcance ${activeScope.toUpperCase()}`}>
      <Button variant="secondary" onClick={onOpenDigest}><Icon name="terminal" size="sm" />Agent Digest (&lt;4KB)</Button>
      <Button variant="secondary" onClick={() => tobi.downloadMasterBugReport()}><Icon name="download" size="sm" />Exportar Reporte</Button>
      <Button variant="secondary" onClick={() => navigate("office")}><Icon name="spark" size="sm" />La Oficina ({working} activos)</Button>
      <Button data-testid="shell-primary-btn" onClick={() => navigate("live-run")}><Icon name="play" size="sm" />Ver ejecución en vivo</Button>
    </PageHeading>

    <section className="panel ts-command-deck" aria-label="Resumen de salud y triaje autónomo">
      <div className="ts-deck-health">
        <div
          className="ts-health-ring"
          style={{ "--pct": numericRate } as CSSProperties}
          role="img"
          aria-label={`Índice de salud ${numericRate}%`}
        >
          <div>
            <strong>{run ? `${numericRate}%` : "—"}</strong>
            <small>Salud QA</small>
          </div>
        </div>
        <div className="ts-health-meta">
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <h2 className="heading-md">Diagnóstico Autónomo</h2>
            <Badge tone={numericRate >= 90 ? "success" : numericRate >= 70 ? "warning" : "danger"}>
              {numericRate >= 90 ? "Production-Ready" : runs.length === 0 ? "Pendiente de Run" : "Requiere Atención"}
            </Badge>
          </div>
          <p>
            Triaje automático por 3 Oráculos (UI DOM, Consola/Red CDP y Contratos API). Listo para consumo de baja latencia vía MCP.
          </p>
          <div className="ts-triage-pills">
            <button type="button" className="ts-triage-chip" onClick={() => navigate("bug-tracker")}>
              <FailureCategoryBadge category="PRODUCT_BUG" />
              <strong>{productBugCount}</strong>
            </button>
            <button type="button" className="ts-triage-chip" onClick={() => navigate("bug-tracker")}>
              <FailureCategoryBadge category="SELECTOR_FRAGILITY" />
              <strong>{selectorFragileCount}</strong>
            </button>
            <button type="button" className="ts-triage-chip" onClick={() => navigate("bug-tracker")}>
              <FailureCategoryBadge category="ENV_DRIFT" />
              <strong>{envDriftCount}</strong>
            </button>
            <span className="ts-triage-chip passive">
              <Badge tone="success">Auto-Resueltos</Badge>
              <strong>{autoResolvedCount}</strong>
            </span>
          </div>
        </div>
      </div>
      <div className="ts-deck-digest">
        <div className="ts-digest-head">
          <span className="mono t-muted" style={{ fontSize: 11 }}>MCP SERVER · 5 TOOLS</span>
          <Badge tone="info">-94% Tokens</Badge>
        </div>
        <strong style={{ fontSize: 14 }}>{digestCount} hallazgo{digestCount === 1 ? "" : "s"} accionable{digestCount === 1 ? "" : "s"}</strong>
        <small>
          {tobi.agentDigest?.untestedRoutes?.length
            ? `${tobi.agentDigest.untestedRoutes.length} rutas aún sin cobertura en PRD`
            : "agent-digest.json sincronizado para Antigravity & OpenCode"}
        </small>
        <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
          <Button variant="secondary" small onClick={onOpenDigest}>Inspeccionar Digest</Button>
          <Button variant="ghost" small onClick={() => navigate("settings")}>Tools MCP</Button>
        </div>
      </div>
    </section>

    <PipelineStepperRail tobi={tobi} onOpenDigest={onOpenDigest} />

    <div className="stat-row">
      <Stat label="Tasa de aprobación" value={metrics.passRate} meta={`${scopedTests.length} tests visibles (${activeScope})`} tone="success" />
      <Stat label="Ejecuciones" value={String(metrics.totalRuns)} meta={`Rama ${project.branch}`} />
      <Stat label="Tests fallidos" value={String(metrics.failedTests)} meta="Requieren revisión" tone="danger" />
      <Stat label="Bugs abiertos" value={String(metrics.openBugs ?? bugs.filter((b) => b.status !== "Resolved").length)} meta={`${autoResolvedCount} auto-resueltos`} tone="warning" />
    </div>

    {runs.length === 0 && (
      <div
        className="panel"
        style={{
          background: "var(--bg)",
          border: "1px solid var(--border)",
          padding: "16px 20px",
          marginBottom: 20,
          borderRadius: "var(--radius-lg)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 16,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <span className="live-pulse" />
          <div>
            <strong style={{ fontSize: 14, color: "var(--text)", display: "block" }}>
              Exploración pendiente en {project.url || "localhost"}
            </strong>
            <small style={{ color: "var(--text-muted)", fontSize: 12 }}>
              Descubrimiento automatizado de rutas, contratos y telemetría E2E.
            </small>
          </div>
        </div>
        <Button
          variant="primary"
          onClick={() => {
            tobi.runLiveAudit(activeScope);
            navigate("live-run");
          }}
          style={{ fontSize: 12.5, fontWeight: 600 }}
        >
          <Icon name="play" size="sm" />
          Iniciar Exploración
        </Button>
      </div>
    )}

    <div className="dashboard-grid">
      <div className="stack">
        <section className="panel">
          <div className="panel-head">
            <h2 className="heading-sm">Ejecuciones recientes</h2>
            <Button variant="ghost" small onClick={() => navigate("test-runs")}>Ver todas<Icon name="arrow" size="sm" /></Button>
          </div>
          <RunsTable tobi={tobi} onOpen={(runId) => { onSelectRun(runId); navigate("run-detail"); }} />
        </section>

        <section className="panel">
          <div className="panel-head">
            <h2 className="heading-sm">Bugs confirmados</h2>
            <Button variant="ghost" small onClick={() => navigate("bug-tracker")}>Abrir tracker<Icon name="arrow" size="sm" /></Button>
          </div>
          <div className="row-list">
            {bugs.map((bug) => (
              <button type="button" className="row-item" key={bug.id} onClick={() => { onSelectBug(bug.id); navigate("bug-detail"); }}>
                <span className="row-icon danger"><Icon name="bug" size="sm" /></span>
                <span className="row-main">
                  <strong>{bug.id} · {bug.title}</strong>
                  <span>{bug.section} · {bug.agent}</span>
                </span>
                <FailureCategoryBadge category={inferFailureCategory(bug)} />
                <Badge tone={severityTone(bug.severity)}>{bug.severity}</Badge>
                <span className="row-chevron"><Icon name="chevron" size="sm" /></span>
              </button>
            ))}
          </div>
        </section>
      </div>

      <div className="stack">
        <section className="panel">
          <div className="panel-head">
            <h2 className="heading-sm">Agentes</h2>
            <Badge tone="agent"><span className="live-pulse" />{working} trabajando</Badge>
          </div>
          <div className="row-list">
            {officeAgents.map((agent) => (
              <button type="button" className="row-item" key={agent.id} onClick={() => navigate("office")}>
                <span className={`agent-initials ${agent.status}`}>{agent.initials}<i /></span>
                <span className="row-main">
                  <strong>{agent.name}</strong>
                  <span className="clamp">{agent.status === "working" ? agent.task : "En descanso"}</span>
                </span>
                <span className="row-chevron"><Icon name="chevron" size="sm" /></span>
              </button>
            ))}
          </div>
        </section>

        <section className="panel">
          <div className="panel-head">
            <h2 className="heading-sm">Actividad reciente</h2>
            <Button variant="ghost" small onClick={() => navigate("live-run")}>Live Run<Icon name="arrow" size="sm" /></Button>
          </div>
          <LogList logs={(liveRun?.telemetryLogs || []).slice(0, 5)} compact />
        </section>
      </div>
    </div>
  </>;
}

/* ==========================================================================
   Test runs
   ========================================================================== */
export function TestRunsPage({ navigate, tobi, onSelectRun }: { navigate: (v: AppView) => void; tobi: Tobi; onSelectRun?: (runId: string) => void }) {
  const { runs, project } = tobi.state;
  return <>
    <PageHeading title="Test Runs" subtitle={`${runs.length} ejecuciones registradas en ${project.name}`}>
      <Button variant="secondary" onClick={() => navigate("specs")}><Icon name="file" size="sm" />Ver specs</Button>
    </PageHeading>
    <section className="panel">
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>Run</th><th className="col-main">Suite</th><th>Estado</th><th className="num">Total</th><th className="num">Pass</th><th className="num">Fail</th><th className="num">Skip</th><th className="num">Duración</th><th>Rama</th><th /></tr></thead>
          <tbody>
            {runs.map((run) => (
              <tr key={run.id} className="clickable" onClick={() => { onSelectRun?.(run.id); navigate("run-detail"); }}>
                <td className="nowrap"><strong>{run.id}</strong></td>
                <td className="col-main"><div className="cell-title"><strong>{run.suite}</strong><small>{run.date}</small></div></td>
                <td><StatusBadge status={run.status} /></td>
                <td className="num">{run.total}</td>
                <td className="num t-success">{run.passed}</td>
                <td className={`num ${run.failed > 0 ? "t-danger" : "t-muted"}`}>{run.failed}</td>
                <td className="num t-muted">{run.skipped}</td>
                <td className="num">{run.duration}</td>
                <td><div className="cell-title"><strong>{run.branch}</strong><small className="mono">{run.commit}</small></div></td>
                <td className="cell-end"><Icon name="chevron" size="sm" /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="panel-foot"><span>{runs.length} ejecución{runs.length === 1 ? "" : "es"}</span></div>
    </section>
  </>;
}

export function RunDetailPage({ navigate, tobi, selectedRunId, onInspectTest, onSelectBug }: { navigate: (v: AppView) => void; tobi: Tobi; selectedRunId?: string; onInspectTest?: (test: any) => void; onSelectBug?: (id: string) => void }) {
  const run = tobi.state.runs?.find((r) => r.id === selectedRunId) || tobi.state.runs?.[0];
  if (!run) {
    return (
      <div className="panel" style={{ padding: 32, textAlign: "center" }}>
        <h2 className="heading-sm">Sin runs registrados</h2>
        <p className="t-muted">No se encontraron ejecuciones para este proyecto.</p>
        <div style={{ marginTop: 16 }}>
          <Button variant="secondary" onClick={() => navigate("test-runs")}>Volver a Test Runs</Button>
        </div>
      </div>
    );
  }
  const activeScope = tobi.auditScope || "fullstack";
  return (
    <RunDetailContent
      key={`${run.id}:${activeScope}`}
      navigate={navigate}
      tobi={tobi}
      run={run}
      activeScope={activeScope}
      onInspectTest={onInspectTest}
      onSelectBug={onSelectBug}
    />
  );
}

function RunDetailContent({
  navigate,
  tobi,
  run,
  activeScope,
  onInspectTest,
  onSelectBug,
}: {
  navigate: (v: AppView) => void;
  tobi: Tobi;
  run: NonNullable<Tobi["state"]["runs"]>[number];
  activeScope: string;
  onInspectTest?: (test: any) => void;
  onSelectBug?: (id: string) => void;
}) {
  const allTests = (run.tests || []) as unknown as TestItem[];
  const tests = allTests.filter((t) => {
    if (activeScope === "frontend") return !isApiSpecOrTest(t.spec, t.name);
    if (activeScope === "backend") return isApiSpecOrTest(t.spec, t.name);
    return true;
  });
  const suiteOptions = resolveSuiteOptions(tobi, tests).filter(([file]) => {
    if (activeScope === "frontend") return !isApiSpecOrTest(file);
    if (activeScope === "backend") return isApiSpecOrTest(file);
    return true;
  });
  const hasFailuresInScope = tests.some((t) => t.status === "Failed");
  const [filter, setFilter] = useState<"all" | "failed" | "passed">(hasFailuresInScope ? "failed" : "all");
  const [query, setQuery] = useState("");
  const [suite, setSuite] = useState("all");
  const [page, setPage] = useState(1);
  const [media, setMedia] = useState<"snapshot" | "video">("snapshot");
  const [selected, setSelected] = useState<TestItem | undefined>(
    tests.find((t) => t.status === "Failed") || tests[0] || allTests[0]
  );
  const pageSize = 12;

  const filtered = tests.filter((t) => {
    if (filter === "failed" && t.status !== "Failed") return false;
    if (filter === "passed" && t.status !== "Passed") return false;
    if (suite !== "all" && t.spec !== suite) return false;
    const q = query.trim().toLowerCase();
    return !q || t.name.toLowerCase().includes(q) || t.spec.toLowerCase().includes(q);
  });
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.min(page, pages);
  const visible = filtered.slice((current - 1) * pageSize, current * pageSize);
  const reset = <T,>(fn: (v: T) => void) => (v: T) => { fn(v); setPage(1); };

  const failed = selected?.status === "Failed";
  const bug = failed && selected ? tobi.state.bugs.find((b) => selected.name.includes(b.id)) || tobi.state.bugs[0] : undefined;
  const diag = bug ? diagOf(bug) : {};
  const failedStep = selected?.steps?.find((s) => s.status === "Failed");
  const steps: StepItem[] = selected?.steps?.length ? selected.steps : (
    selected
      ? [
          { action: "Navigate", target: "/login", status: "Passed", duration: "180ms" },
          { action: "Assert", target: "expect().toBeVisible()", status: "Passed", duration: "35ms" },
        ]
      : []
  );
  const passedPct = (run.passed / Math.max(1, run.total)) * 100;

  return <>
    <div className="detail-back"><Button variant="ghost" onClick={() => navigate("test-runs")}><Icon name="chevron" size="sm" />Test Runs</Button></div>
    <PageHeading title={`Run ${run.id}`} subtitle={`${run.suite} · Alcance ${activeScope.toUpperCase()}`}>
      <Button variant="secondary" onClick={() => tobi.downloadMasterBugReport()}><Icon name="download" size="sm" />Bug report (.md)</Button>
    </PageHeading>

    <section className="panel">
      <div className="result-banner">
        <div className="result-banner-main">
          <span className={`result-icon ${run.failed > 0 ? "failed" : "passed"}`}><Icon name={run.failed > 0 ? "alert" : "check"} size="lg" /></span>
          <div>
            <div className="heading-md">{run.passed} aprobados, {run.failed} {run.failed === 1 ? "fallido" : "fallidos"}</div>
            <p>{tests.length} tests visibles ({activeScope}) en {suiteOptions.length} suites</p>
          </div>
        </div>
        <div className="meter" role="img" aria-label={`${run.passed} aprobados y ${run.failed} fallidos de ${run.total}`}>
          <i className="ok" style={{ width: `${passedPct}%` }} /><i className="ko" style={{ width: `${100 - passedPct}%` }} />
        </div>
      </div>
      <div className="facts">
        <div><small>Estado</small><StatusBadge status={run.status} /></div>
        <div><small>Alcance</small><Badge tone="info">{activeScope.toUpperCase()}</Badge></div>
        <div><small>Duración</small><strong>{run.duration}</strong></div>
        <div><small>Rama</small><strong>{run.branch}</strong></div>
        <div><small>Commit</small><strong>{run.commit}</strong></div>
        <div><small>Fecha</small><strong>{run.date}</strong></div>
      </div>
    </section>

    <div className="detail-layout">
      <section className="panel">
        <div className="panel-head">
          <h2 className="heading-sm">Tests ({tests.length})</h2>
          <Tabs value={filter} onChange={reset(setFilter)} items={[
            { id: "all", label: "Todos", count: tests.length },
            { id: "failed", label: "Fallidos", count: tests.filter((t) => t.status === "Failed").length },
            { id: "passed", label: "Aprobados", count: tests.filter((t) => t.status === "Passed").length },
          ]} />
        </div>
        {allTests.length > tests.length && (
          <div data-testid="scope-hidden-notice" className="scope-hidden-notice" style={{ padding: "8px 12px", background: "rgba(56, 189, 248, 0.1)", borderBottom: "1px solid rgba(56, 189, 248, 0.2)", fontSize: 11, color: "var(--accent)" }}>
            Hay {allTests.length - tests.length} tests fuera del alcance activo ({activeScope}).
          </div>
        )}
        <div className="toolbar">
          <div className="grow"><SearchField placeholder="Buscar test o spec" value={query} onChange={reset(setQuery)} /></div>
          <select className="select" aria-label="Filtrar por suite" value={suite} onChange={(e) => reset(setSuite)(e.target.value)}>
            <option value="all">Todas las suites ({suiteOptions.length})</option>
            {suiteOptions.map(([file, label]) => <option key={file} value={file}>{label}</option>)}
          </select>
        </div>
        <div className="test-list-body">
          {visible.map((t) => (
            <button
              type="button"
              key={t.name}
              className={`test-result ${selected?.name === t.name ? "selected" : ""}`}
              onClick={() => {
                setSelected(t);
                if (onInspectTest) onInspectTest(t);
              }}
            >
              <span className={`test-state ${t.status === "Passed" ? "passed" : "failed"}`}><Icon name={t.status === "Passed" ? "check" : "x"} size="sm" /></span>
              <span><strong>{t.name}</strong><small>{t.spec} · {isApiSpecOrTest(t.spec, t.name) ? "API HTTP" : "UI E2E"}</small></span>
              <code>{t.duration}</code>
            </button>
          ))}
          {visible.length === 0 && <div className="empty"><strong>Sin resultados</strong><span>Prueba con otro filtro, búsqueda o alcance.</span></div>}
        </div>
        <div className="panel-foot">
          <span>{filtered.length === 0 ? "0 tests" : `${(current - 1) * pageSize + 1}–${Math.min(current * pageSize, filtered.length)} de ${filtered.length}`}</span>
          <div className="pagination">
            <Button variant="secondary" small disabled={current <= 1} onClick={() => setPage(current - 1)}>Anterior</Button>
            <span>{current}/{pages}</span>
            <Button variant="secondary" small disabled={current >= pages} onClick={() => setPage(current + 1)}>Siguiente</Button>
          </div>
        </div>
      </section>

      <aside className="panel inspector" aria-label="Detalle del test">
        <div className="inspector-title">
          <div className="inspector-meta"><StatusBadge status={selected?.status || "Passed"} /><span className="mono">{selected?.duration}</span><span className="mono">{selected?.spec}</span></div>
          <h3>{selected?.name}</h3>
        </div>
        <div className="media-bar">
          <Tabs value={media} onChange={setMedia} items={[{ id: "snapshot", label: "Captura" }, { id: "video", label: "Video" }]} />
          <span className="url-pill">{selected?.spec}</span>
        </div>
        <div className="media">
          {media === "video" ? (
            selected?.videoUrl ? (
              <video key={selected.videoUrl} src={selected.videoUrl} controls muted loop playsInline />
            ) : (
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minHeight: 180, background: "rgba(0,0,0,0.3)", color: "var(--muted)", gap: 6, padding: 16 }}>
                <Icon name="video" size="md" />
                <span style={{ fontSize: 12 }}>Sin grabación de video registrada para este test</span>
              </div>
            )
          ) : selected?.screenshot ? (
            <img src={selected.screenshot} alt={`Captura de ${selected.name}`} />
          ) : (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minHeight: 180, background: "rgba(0,0,0,0.3)", color: "var(--muted)", gap: 6, padding: 16 }}>
              <Icon name="search" size="md" />
              <span style={{ fontSize: 12 }}>Sin captura disponible para este test</span>
            </div>
          )}
        </div>

        {failed && (() => {
          const cat = inferFailureCategory(bug || { title: selected?.name, entonces: failedStep?.actual || "" });
          const heal = inferHealingCandidate(bug || { title: selected?.name, failureCategory: cat });
          return (
            <div className="callout danger">
              <div className="callout-title" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <Icon name="alert" size="sm" />Por qué falló{bug ? ` · ${bug.id}` : ""}
                </span>
                <FailureCategoryBadge category={cat} />
              </div>
              {failedStep?.expected && (
                <div className="compare">
                  <div className="good"><small>Esperado</small><code>{failedStep.expected}</code></div>
                  <div className="bad"><small>Obtenido</small><code>{failedStep.actual}</code></div>
                </div>
              )}
              {diag.whiteBoxHypothesis && <p>{diag.whiteBoxHypothesis}</p>}
              {diag.recommendedFix && <p><strong>Cómo arreglarlo: </strong>{diag.recommendedFix}</p>}
              {heal && (
                <div className="heal-inline-box">
                  <small>Auto-Heal sugerido ({Math.round((heal.confidence || 0.9) * 100)}%):</small>
                  <code>{heal.suggestedLocator}</code>
                </div>
              )}
            </div>
          );
        })()}

        <div className="section-label"><span>Pasos ({steps.length})</span><Badge tone="agent">Playwright</Badge></div>
        <StepList steps={steps} />

        <div className="inspector-actions">
          <Button small onClick={() => selected && onInspectTest && onInspectTest(selected)}><Icon name="eye" size="sm" />Ver Detalle Studio</Button>
          <Button variant="secondary" small onClick={() => { if (bug) onSelectBug?.(bug.id); navigate("diagnostic"); }}><Icon name="pulse" size="sm" />Diagnóstico</Button>
          <Button variant="secondary" small onClick={() => navigate("specs")}><Icon name="code" size="sm" />Ver spec</Button>
          {bug && <Button small onClick={() => { onSelectBug?.(bug.id); navigate("bug-detail"); }}>Abrir {bug.id}<Icon name="arrow" size="sm" /></Button>}
        </div>
      </aside>
    </div>
  </>;
}

/* ==========================================================================
   Live run
   ========================================================================== */
export function LiveRunPage({ tobi }: { tobi: Tobi }) {
  const [filter, setFilter] = useState<"all" | "ACTION" | "WARN">("all");
  const [selected, setSelected] = useState(0);
  const [mode, setMode] = useState<"screenshot" | "video">("screenshot");
  const { liveRun, project } = tobi.state;
  const step = liveRun.steps[selected] || liveRun.steps[0];
  const pct = liveRun.totalSteps > 0 ? Math.min(100, Math.round(((liveRun.currentStep + 1) / liveRun.totalSteps) * 100)) : (liveRun.status === "Running" ? 50 : 0);
  const logs = liveRun.telemetryLogs.filter((l) => filter === "all" || l.level === filter);
  const stepState = (s: string) => (s === "Passed" ? "passed" : s === "Failed" ? "failed" : s === "Running" ? "running" : "queued");

  return <>
    <PageHeading title={`Live Run ${liveRun.id}`} subtitle={liveRun.suite}>
      <Badge tone="agent"><span className="live-pulse" />{liveRun.status}</Badge>
    </PageHeading>

    <section className="panel live-status">
      <div className="live-status-main">
        <span className="connection-dot" />
        <strong>{tobi.connected ? "Conectado en tiempo real" : "Modo local"}</strong>
        <span className="t-muted">{liveRun.target}</span>
      </div>
      <div className="progress">
        <div className="progress-bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${pct}%` }} /></div>
        <strong>{liveRun.totalSteps > 0 ? `${Math.min(liveRun.currentStep + 1, liveRun.totalSteps)}/${liveRun.totalSteps} pasos` : (liveRun.status === "Running" ? "Ejecución en curso..." : "0 pasos")}</strong>
        <code>{liveRun.elapsedTime}</code>
      </div>
    </section>

    <div className="live-layout">
      <section className="panel">
        <div className="media-bar">
          <div className="browser-dots"><span /><span /><span /></div>
          <span className="url-pill">{liveRun.target}{step?.target.startsWith("/") ? step.target : ""}</span>
          <Tabs value={mode} onChange={setMode} items={[{ id: "screenshot", label: "Captura" }, { id: "video", label: "Video" }]} />
        </div>
        <div className="media" style={{ borderBottom: 0 }}>
          {mode === "screenshot" ? (
            (step?.screenshot || tobi.state.runs[0]?.tests?.find(t => t.screenshot)?.screenshot) ? (
              <>
                <img src={step?.screenshot || tobi.state.runs[0]?.tests?.find(t => t.screenshot)?.screenshot} alt={step?.description || "Ejecución en vivo"} />
                <div className="hud">
                  <div><Badge tone="agent"><Icon name="spark" size="sm" />{step?.agent || "Explorer QA"}</Badge></div>
                  <strong>Paso {step?.index || 1} · {step?.action || "Test"}</strong>
                  <code>{step?.target || project.url}</code>
                  <small>{step?.description}</small>
                </div>
              </>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minHeight: 280, background: "rgba(0,0,0,0.35)", color: "var(--muted)", gap: 8, padding: 24 }}>
                <Icon name="search" size="lg" />
                <strong style={{ fontSize: 13, color: "var(--fg)" }}>Esperando capturas de {project.name}</strong>
                <span style={{ fontSize: 11, maxWidth: 360, textAlign: "center", lineHeight: 1.4 }}>
                  {liveRun.steps.length === 0
                    ? "No hay pasos ejecutados todavía. Hacé clic en 'Re-auditar alcance' para que los agentes naveguen tu frontend."
                    : `Paso ${step?.index || 1}: ${step?.action || "Esperando acción..."}`}
                </span>
              </div>
            )
          ) : (
            (liveRun.videoUrl || step?.videoUrl || tobi.state.runs[0]?.tests?.find(t => t.videoUrl)?.videoUrl) ? (
              <video
                key={step?.videoUrl || liveRun.videoUrl || tobi.activeProjectId}
                src={step?.videoUrl || liveRun.videoUrl || tobi.state.runs[0]?.tests?.find(t => t.videoUrl)?.videoUrl || ""}
                controls
                autoPlay
                loop
                muted
                playsInline
              />
            ) : (
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minHeight: 280, background: "rgba(0,0,0,0.35)", color: "var(--muted)", gap: 8, padding: 24 }}>
                <Icon name="video" size="lg" />
                <strong style={{ fontSize: 13, color: "var(--fg)" }}>Sin video disponible para {project.name}</strong>
                <span style={{ fontSize: 11, maxWidth: 360, textAlign: "center", lineHeight: 1.4 }}>
                  Las grabaciones .webm se generan automáticamente al ejecutar la auditoría de Playwright sobre tu aplicación.
                </span>
              </div>
            )
          )}
        </div>
      </section>

      <aside className="panel">
        <div className="panel-head"><h2 className="heading-sm">Pasos</h2><Badge tone="info">{liveRun.steps.length}</Badge></div>
        {liveRun.steps.map((s, i) => (
          <button type="button" className={`live-step ${selected === i ? "selected" : ""}`} key={s.index} onClick={() => setSelected(i)}>
            <span className={`step-state ${stepState(s.status)}`}>{s.status === "Passed" ? <Icon name="check" size="sm" /> : s.index}</span>
            <span><small>{s.action}</small><code>{s.target}</code><p>{s.description}</p></span>
            <span className="dur">{s.duration}</span>
          </button>
        ))}
      </aside>
    </div>

    <section className="panel">
      <div className="panel-head">
        <h2 className="heading-sm">Consola</h2>
        <Tabs value={filter} onChange={setFilter} items={[{ id: "all", label: "Todo", count: liveRun.telemetryLogs.length }, { id: "ACTION", label: "Acciones" }, { id: "WARN", label: "Alertas" }]} />
      </div>
      <div className="console"><LogList logs={logs} /></div>
      <div className="panel-foot"><span>Proyecto {project.name}</span><span className="mono">{project.url?.replace("[::1]", "localhost")}</span></div>
    </section>
  </>;
}
