import { useState } from "react";
import { OfficeView } from "../components/OfficeView";
import {
  type AppView,
  type IconName,
  type TestItem,
  type Tobi,
  Badge,
  Button,
  Icon,
  PageHeading,
  Stat,
  StatusBadge,
  isApiSpecOrTest,
} from "./shared";

/* ==========================================================================
   Specs & suites
   ========================================================================== */
export function SpecsPage({ navigate, tobi }: { navigate: (v: AppView) => void; tobi: Tobi }) {
  const allSpecs = tobi.state.specs;
  const activeScope = tobi.auditScope || "fullstack";
  const filteredSpecs = allSpecs.filter((s) => {
    if (activeScope === "frontend") return !isApiSpecOrTest(s.name, s.domain);
    if (activeScope === "backend") return isApiSpecOrTest(s.name, s.domain);
    return true;
  });
  const specs = filteredSpecs.length > 0 ? filteredSpecs : allSpecs;
  const [name, setName] = useState(specs[0]?.name || "");
  const [copied, setCopied] = useState(false);
  const spec = specs.find((s) => s.name === name) || specs[0];
  const lines = (spec?.code || "").split("\n");
  const total = specs.reduce((n, s) => n + s.testsCount, 0);
  const copy = () => { if (!spec) return; navigator.clipboard?.writeText(spec.code); setCopied(true); setTimeout(() => setCopied(false), 2000); };

  return <>
    <PageHeading title="Test Specs" subtitle={`${specs.length} archivos Playwright (${activeScope.toUpperCase()})`}>
      <Button variant="secondary" onClick={copy}><Icon name={copied ? "check" : "copy"} size="sm" />{copied ? "Copiado" : "Copiar código"}</Button>
    </PageHeading>
    <div className="stat-row">
      <Stat label="Specs" value={String(specs.length)} meta={`Alcance ${activeScope}`} />
      <Stat label="Casos de prueba" value={String(total)} meta="Definidos en alcance" />
      <Stat label="Aprobación" value={tobi.state.metrics.passRate} meta="Último run" tone="success" />
      <Stat label="Último run" value={tobi.state.metrics.activeRun} meta={tobi.state.project.lastAudit} />
    </div>
    <section className="panel workbench">
      <aside className="file-tree" aria-label="Archivos" data-testid="specs-file-tree">
        <div className="file-tree-head">specs/ ({activeScope})</div>
        {specs.map((s) => (
          <button type="button" key={s.name} className={`nav-item ${s.name === spec?.name ? "active" : ""}`} onClick={() => setName(s.name)} title={s.name} data-testid="specs-file-item">
            <Icon name="file" size="sm" /><span>{s.name}</span>
          </button>
        ))}
      </aside>
      <div className="editor">
        <div className="editor-bar">
          <span className="name"><Icon name="file" size="sm" />{spec?.name}</span>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <Badge tone={isApiSpecOrTest(spec?.name, spec?.domain) ? "info" : "agent"}>
              {isApiSpecOrTest(spec?.name, spec?.domain) ? "API HTTP" : "UI E2E"}
            </Badge>
            <Badge tone="success"><Icon name="check" size="sm" />{spec?.status}</Badge>
            <span className="t-muted">{spec?.testsCount} tests</span>
          </div>
        </div>
        <div className="code-lines">
          {lines.map((line, i) => (
            <div key={i} className="code-line-row">
              <span className="line-num">{i + 1}</span>
              <code className={`line-code ${line.includes("expect(") ? "code-highlight" : ""}`} data-testid={line.includes("expect(") ? "specs-line-assert" : undefined}>{line}</code>
            </div>
          ))}
        </div>
        <div className="editor-foot">
          <span className="t-muted">{spec?.domain} · {spec?.lastRun}</span>
          <Button variant="secondary" small onClick={() => navigate("run-detail")}>Ver resultados</Button>
        </div>
      </div>
      <aside className="timeline-col" style={{ borderLeft: "1px solid var(--border)" }}>
        <div className="panel-head"><h2 className="heading-sm">Historial</h2></div>
        <div className="timeline">
          <div><span className="dot" /><p><small>Ahora</small><strong>Generado por Spec Writer</strong><em>{tobi.state.project.name}</em></p></div>
          <div><span className="dot" /><p><small>Auditoría</small><strong>Rutas extraídas del código</strong><em>Orchestrator</em></p></div>
          <div><span className="dot" /><p><small>Cobertura BDD</small><strong>Cubre BUG-01</strong><em>Telemetry Auditor</em></p></div>
        </div>
      </aside>
    </section>
  </>;
}

export function SuitesPage({ navigate, tobi, onInspectTest }: { navigate: (v: AppView) => void; tobi: Tobi; onInspectTest?: (test: any) => void }) {
  const allSuites = tobi.state.suites;
  const activeScope = tobi.auditScope || "fullstack";
  const filteredSuites = allSuites.filter((s) => {
    if (activeScope === "frontend") return !isApiSpecOrTest(s.specFile, s.name);
    if (activeScope === "backend") return isApiSpecOrTest(s.specFile, s.name);
    return true;
  });
  const suites = filteredSuites.length > 0 ? filteredSuites : allSuites;
  const [name, setName] = useState(suites[0]?.name || "");
  const current = suites.find((s) => s.name === name) || suites[0];
  const tests = ((tobi.state.runs?.[0]?.tests ?? []) as unknown as TestItem[]).filter((t) => t.spec === current?.specFile);

  const untestedRoutes = tobi.agentDigest?.untestedRoutes || [];

  return <>
    <PageHeading title="Suites" subtitle={`${suites.length} suites automatizadas (${activeScope.toUpperCase()})`}>
      <Button onClick={() => navigate("specs")}><Icon name="file" size="sm" />Ver specs</Button>
    </PageHeading>
    {untestedRoutes.length > 0 && (
      <section className="panel" style={{ padding: "12px 16px", background: "var(--warning-bg)", borderColor: "var(--warning-line)" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <Badge tone="warning">Cobertura PRD</Badge>
            <strong style={{ fontSize: 13 }}>{untestedRoutes.length} rutas descubiertas sin tests vinculados:</strong>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {untestedRoutes.slice(0, 5).map((r) => (
                <code key={r} style={{ fontSize: 11.5, background: "var(--bg)", padding: "2px 6px", borderRadius: 4, border: "1px solid var(--warning-line)" }}>{r}</code>
              ))}
            </div>
          </div>
          <Button variant="secondary" small onClick={() => tobi.runLiveAudit(activeScope)}>Generar Cobertura</Button>
        </div>
      </section>
    )}
    <div className="suite-layout">
      <section className="panel">
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Suite</th><th>Alcance</th><th>Estado</th><th>Aprobación</th><th className="num">Tests</th><th className="num">Duración</th><th /></tr></thead>
            <tbody>
              {suites.map((s) => {
                const isApi = isApiSpecOrTest(s.specFile, s.name);
                return (
                  <tr key={s.name} className="clickable" onClick={() => setName(s.name)} style={s.name === current?.name ? { background: "var(--nav-selected)" } : undefined}>
                    <td><div className="cell-title"><strong>{s.name}</strong><small>{s.description}</small></div></td>
                    <td><Badge tone={isApi ? "info" : "agent"}>{isApi ? "API HTTP" : "UI E2E"}</Badge></td>
                    <td><StatusBadge status={s.status} /></td>
                    <td><div style={{ display: "flex", alignItems: "center", gap: 10 }}><span className="rate-bar"><i style={{ width: s.passRate }} /></span><span className="rate">{s.passRate}</span></div></td>
                    <td className="num">{s.tests}</td>
                    <td className="num">{s.duration}</td>
                    <td className="cell-end"><Icon name="chevron" size="sm" /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
      {current && (
        <aside className="panel">
          <div className="inspector-title">
            <div className="inspector-meta"><StatusBadge status={current.status} /><span className="mono">{current.specFile}</span></div>
            <h3>{current.name}</h3>
            <p>{current.description}</p>
          </div>
          <div className="facts">
            <div><small>Tests</small><strong>{current.tests}</strong></div>
            <div><small>Aprobación</small><strong>{current.passRate}</strong></div>
            <div><small>Duración</small><strong>{current.duration}</strong></div>
          </div>
          <div className="row-list">
            {tests.map((t) => (
              <div
                className="row-item clickable"
                key={t.name}
                style={{ cursor: "pointer" }}
                onClick={() => onInspectTest && onInspectTest(t)}
              >
                <span className={`test-state ${t.status === "Passed" ? "passed" : "failed"}`}><Icon name={t.status === "Passed" ? "check" : "x"} size="sm" /></span>
                <span className="row-main"><strong>{t.name}</strong></span>
                <code className="t-muted">{t.duration}</code>
              </div>
            ))}
            {tests.length === 0 && <div className="empty"><strong>Sin tests en el último run</strong></div>}
          </div>
          <div className="inspector-actions"><Button variant="secondary" small onClick={() => navigate("specs")}>Abrir {current.specFile}</Button></div>
        </aside>
      )}
    </div>
  </>;
}

/* ==========================================================================
   Office (unchanged component), integrations, settings
   ========================================================================== */
export function OfficePage({ navigate, tobi }: { navigate: (v: AppView) => void; tobi: Tobi }) {
  return <OfficeView navigate={navigate} tobi={tobi} Badge={Badge} Button={Button} Icon={Icon} PageHeading={PageHeading} />;
}

const MCP_NATIVE_TOOLS = [
  { name: "tobitests_bootstrap", desc: "Escanea stack, rutas App Router/API, esquemas y genera prd-ground-truth.json + test-matrix.json." },
  { name: "tobitests_run_audit", desc: "Ejecuta Playwright + ingesta con clasificación (PRODUCT_BUG / SELECTOR_FRAGILITY / ENV_DRIFT)." },
  { name: "tobitests_get_digest", desc: "Devuelve agent-digest.json (< 4 KB) ahorrando ~94% de tokens para Antigravity, OpenCode y Cursor." },
  { name: "tobitests_heal_selectors", desc: "Detecta locators frágiles y reescribe specs/*.spec.ts con getByTestId / getByRole semánticos." },
  { name: "tobitests_blackboard_sync", desc: "Sincroniza antigravity-live.json y paso activo (1-8) con La Oficina 2.5D." },
];

export function NativeMcpPanel() {
  const [copiedMcpCfg, setCopiedMcpCfg] = useState(false);
  const copyMcpConfig = () => {
    const snippet = JSON.stringify({
      mcpServers: {
        tobitests: {
          command: "python",
          args: ["scripts/tobitests_mcp.py"],
        },
      },
    }, null, 2);
    navigator.clipboard?.writeText(snippet);
    setCopiedMcpCfg(true);
    setTimeout(() => setCopiedMcpCfg(false), 2000);
  };

  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h2 className="heading-sm">Servidor MCP Nativo (scripts/tobitests_mcp.py)</h2>
          <p>5 tools JSON-RPC 2.0 sobre stdio listas para OpenCode, Antigravity, Claude Code y Cursor</p>
        </div>
        <Button variant="secondary" small onClick={copyMcpConfig}>
          <Icon name={copiedMcpCfg ? "check" : "copy"} size="sm" />
          {copiedMcpCfg ? "¡Config copiada!" : "Copiar opencode.json MCP"}
        </Button>
      </div>
      <div className="mcp-tool-grid">
        {MCP_NATIVE_TOOLS.map((tool) => (
          <div className="mcp-tool-card" key={tool.name}>
            <code>{tool.name}</code>
            <p>{tool.desc}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

export function IntegrationsPage({ tobi }: { tobi: Tobi }) {
  const { project } = tobi.state;
  const items = [
    { icon: "play" as IconName, tone: "", name: "@playwright/mcp", role: "Ejecuta las pruebas", text: "Navega la app usando el árbol de accesibilidad y escribe los specs.", badge: "Motor de acción" },
    { icon: "pulse" as IconName, tone: "agent", name: "@chromedevtools/chrome-devtools-mcp", role: "Diagnostica", text: "Lee consola, red y rendimiento mientras corren las pruebas.", badge: "Motor de diagnóstico" },
    { icon: "terminal" as IconName, tone: "agent", name: "TobiTests MCP Server (tobitests_mcp.py)", role: "Handoff & Ahorro de Tokens", text: "Expone bootstrap, run_audit, get_digest (<4KB), heal_selectors y blackboard_sync por stdio.", badge: "MCP Nativo (5 Tools)" },
    { icon: "code" as IconName, tone: "success", name: `Repositorio ${project.name}`, role: "Código fuente", text: project.repoPath || project.url, badge: `Rama ${project.branch}` },
  ];
  return <>
    <PageHeading title="Integraciones" subtitle="Herramientas conectadas a los agentes.">
      <Badge tone="success"><span className="connection-dot" />Todo conectado</Badge>
    </PageHeading>
    <section className="panel">
      {items.map((it) => (
        <div className="integration" key={it.name}>
          <span className={`integration-icon ${it.tone}`}><Icon name={it.icon} /></span>
          <div>
            <h3>{it.name}<Badge tone="success">Conectado</Badge></h3>
            <p><strong>{it.role}.</strong> {it.text}</p>
          </div>
          <Badge tone="info">{it.badge}</Badge>
        </div>
      ))}
    </section>
    <NativeMcpPanel />
  </>;
}

export function SettingsPage({ tobi }: { tobi: Tobi }) {
  const { project, officeAgents } = tobi.state;
  const items = [
    { icon: "play" as IconName, tone: "", name: "@playwright/mcp", role: "Ejecución de pruebas", text: "Navega la app usando el árbol de accesibilidad y escribe los specs.", badge: "Motor de acción" },
    { icon: "pulse" as IconName, tone: "agent", name: "@chromedevtools/chrome-devtools-mcp", role: "Telemetría y DevTools", text: "Lee consola, red y rendimiento mientras corren las pruebas.", badge: "Motor de diagnóstico" },
    { icon: "terminal" as IconName, tone: "agent", name: "TobiTests MCP Server (tobitests_mcp.py)", role: "MCP Nativo Local", text: "Servidor JSON-RPC 2.0 sobre stdio para agentes externos con digest compacto (<4KB).", badge: "5 Tools Activas" },
    { icon: "code" as IconName, tone: "success", name: `Repositorio ${project.name}`, role: "Código fuente", text: project.repoPath || project.url, badge: `Rama ${project.branch}` },
  ];
  return <>
    <PageHeading title="Settings" subtitle={`Configuración y herramientas de ${project.name}`} />
    <section className="panel">
      <div className="panel-head"><h2 className="heading-sm">Proyecto</h2><Badge tone="success"><span className="connection-dot" />Vinculado</Badge></div>
      <div className="defs" data-testid="settings-project-defs">
        <div><small>Frontend</small><code>{project.url}</code></div>
        <div><small>Backend</small><code>{project.backendUrl || "http://localhost:3001"}</code></div>
        <div><small>Rama</small><code>{project.branch}</code></div>
        <div><small>Repositorio</small><code>{project.repoPath}</code></div>
      </div>
    </section>

    <section className="panel">
      <div className="panel-head"><h2 className="heading-sm">Herramientas MCP e Integraciones</h2><Badge tone="success"><span className="connection-dot" />Conectado</Badge></div>
      {items.map((it) => (
        <div className="integration" key={it.name}>
          <span className={`integration-icon ${it.tone}`}><Icon name={it.icon} /></span>
          <div>
            <h3>{it.name}</h3>
            <p><strong>{it.role}:</strong> {it.text}</p>
          </div>
          <Badge tone="info">{it.badge}</Badge>
        </div>
      ))}
    </section>

    <NativeMcpPanel />

    <section className="panel">
      <div className="panel-head"><h2 className="heading-sm">Agentes de prueba</h2><span className="t-muted">{officeAgents.length} configurados</span></div>
      <div className="row-list">
        {officeAgents.map((a) => (
          <div className="row-item" key={a.id}>
            <span className={`agent-initials ${a.status}`}>{a.initials}<i /></span>
            <span className="row-main"><strong>{a.name}</strong><span>{a.role}</span></span>
            <Button variant="secondary" small onClick={() => tobi.toggleAgentStatus(a.id)}>{a.status === "working" ? "Pausar" : "Activar"}</Button>
          </div>
        ))}
      </div>
    </section>
  </>;
}
