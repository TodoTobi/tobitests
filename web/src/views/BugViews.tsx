import { useState } from "react";
import { inferFailureCategory, inferHealingCandidate } from "../hooks/useTobiState";
import {
  type AppView,
  type Tobi,
  Badge,
  Button,
  FailureCategoryBadge,
  Icon,
  PageHeading,
  SearchField,
  Severity,
  StatusBadge,
  Tabs,
  diagOf,
} from "./shared";

/* ==========================================================================
   Bugs
   ========================================================================== */
export function BugTrackerPage({ navigate, tobi, onSelectBug }: { navigate: (v: AppView) => void; tobi: Tobi; onSelectBug: (id: string) => void }) {
  const [reportOpen, setReportOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<"all" | "PRODUCT_BUG" | "SELECTOR_FRAGILITY" | "ENV_DRIFT">("all");
  const activeScope = tobi.auditScope || "fullstack";
  const q = search.toLowerCase();
  const list = tobi.state.bugs.filter((b) => {
    const matchesSearch = b.id.toLowerCase().includes(q) || b.title.toLowerCase().includes(q) || b.section.toLowerCase().includes(q);
    if (!matchesSearch) return false;
    if (categoryFilter === "all") return true;
    return inferFailureCategory(b) === categoryFilter;
  });
  const open = (id: string) => { onSelectBug(id); navigate("bug-detail"); };

  return <>
    <PageHeading title="Bug Tracker" subtitle={`${list.length} incidentes documentados · Alcance ${activeScope.toUpperCase()}`}>
      <Button variant="secondary" disabled={tobi.isHealing} onClick={() => tobi.triggerSelfHeal(true)}>
        <Icon name="spark" size="sm" />{tobi.isHealing ? "Curando..." : "Auto-Heal Selectores"}
      </Button>
      <Button variant="secondary" onClick={() => setReportOpen(true)}><Icon name="eye" size="sm" />Vista previa</Button>
      <Button onClick={() => tobi.downloadMasterBugReport()}><Icon name="download" size="sm" />Descargar reporte (.md)</Button>
    </PageHeading>
    <section className="panel">
      <div className="toolbar">
        <SearchField placeholder="Buscar por ID, título o sección" value={search} onChange={setSearch} />
        <Tabs
          value={categoryFilter}
          onChange={setCategoryFilter}
          items={[
            { id: "all", label: "Todos", count: tobi.state.bugs.length },
            { id: "PRODUCT_BUG", label: "Producto" },
            { id: "SELECTOR_FRAGILITY", label: "Selectores" },
            { id: "ENV_DRIFT", label: "Entorno" },
          ]}
        />
        <span className="t-muted">{list.length} {list.length === 1 ? "bug" : "bugs"}</span>
      </div>
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>Bug</th><th>Clasificación</th><th>Severidad</th><th>Estado</th><th>Sección</th><th>Run</th><th>Detectado por</th><th /></tr></thead>
          <tbody>
            {list.map((bug) => {
              const cat = inferFailureCategory(bug);
              return (
                <tr key={bug.id} className="clickable" onClick={() => open(bug.id)}>
                  <td>
                    <div className="cell-title">
                      <strong>{bug.id} · {bug.title}</strong>
                      <small>{bug.date}{bug.priority ? ` · ${bug.priority}` : ""}{bug.autoResolved ? " · Auto-resuelto" : ""}</small>
                    </div>
                  </td>
                  <td><FailureCategoryBadge category={cat} /></td>
                  <td><Severity value={bug.severity} /></td>
                  <td><StatusBadge status={bug.status} /></td>
                  <td>{bug.section}</td>
                  <td className="mono">{bug.runId}</td>
                  <td>{bug.agent}</td>
                  <td className="cell-end"><Icon name="chevron" size="sm" /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {list.length === 0 && <div className="empty"><strong>Sin resultados</strong><span>Ningún bug coincide con “{search}”.</span></div>}
      </div>
    </section>

    {reportOpen && (
      <div className="modal-backdrop" onClick={() => setReportOpen(false)}>
        <div className="panel modal" role="dialog" aria-modal="true" aria-label="Vista previa del reporte" onClick={(e) => e.stopPropagation()}>
          <div className="panel-head">
            <div><h2 className="heading-md">Reporte de bugs</h2><p>{list.length} bugs · {tobi.state.project.name}</p></div>
            <Button variant="icon" label="Cerrar" onClick={() => setReportOpen(false)}><Icon name="x" /></Button>
          </div>
          <pre className="pre">{list.map((b) => `Escenario:\nNombre y sección: ${b.id}: ${b.title}, sección: ${b.section}\n\nPasos para reproducir:\nDado que ${b.dadoQue}\nCuando ${b.cuando}\nEntonces ${b.entonces}`).join("\n\n---\n\n")}</pre>
          <div className="modal-actions">
            <Button variant="secondary" onClick={() => setReportOpen(false)}>Cerrar</Button>
            <Button onClick={() => { tobi.downloadMasterBugReport(); setReportOpen(false); }}><Icon name="download" size="sm" />Descargar (.md)</Button>
          </div>
        </div>
      </div>
    )}
  </>;
}

export function BugDetailPage({ navigate, tobi, selectedBugId }: { navigate: (v: AppView) => void; tobi: Tobi; selectedBugId?: string }) {
  const [evidence, setEvidence] = useState<"capture" | "console" | "diag" | "spec" | "plantillas">("capture");
  const [mode, setMode] = useState<"video" | "snapshot">("video");
  const [copied, setCopied] = useState(false);
  const bug = tobi.state.bugs.find((b) => b.id === selectedBugId) || tobi.state.bugs[0];
  if (!bug) {
    return (
      <div className="panel" style={{ padding: 32, textAlign: "center" }}>
        <h2 className="heading-sm">Sin bugs registrados</h2>
        <p className="t-muted">No se encontraron incidentes para este proyecto.</p>
        <div style={{ marginTop: 16 }}>
          <Button variant="secondary" onClick={() => navigate("bug-tracker")}>Volver a Bug Tracker</Button>
        </div>
      </div>
    );
  }
  const diag = diagOf(bug);
  const isTobi = tobi.activeProjectId === "tobitests" || tobi.activeProjectId === "tobi";
  const video = bug.videoUrl || (isTobi ? "/evidence/videos/tobitests-bug-01-replay.webm" : null);
  const screenshot = bug.screenshot || (isTobi ? "/evidence/bugs/tobi-bug-01-detail.png" : null);

  const copy = () => { tobi.copyBddToClipboard(bug); setCopied(true); setTimeout(() => setCopied(false), 2000); };

  const blocks: { title: string; tone: string; text: string }[] = [
    { title: "Qué se observó", tone: "success", text: diag.observedFact || bug.entonces },
    { title: "Causa probable", tone: "agent", text: diag.whiteBoxHypothesis || (isTobi ? "El feed no resetea su búfer al alternar el agente seleccionado." : "Divergencia entre estado local y caché del cliente.") },
    { title: "Verificación", tone: "info", text: diag.reproductionSpec ? `Cubierto por ${diag.reproductionSpec}.` : "Sin spec asociado." },
    { title: "Solución recomendada", tone: "warning", text: diag.recommendedFix || "Sincronizar mutaciones en un store global o invalidar query." },
  ];

  return <>
    <div className="detail-back"><Button variant="ghost" onClick={() => navigate("bug-tracker")}><Icon name="chevron" size="sm" />Bug Tracker</Button></div>
    <PageHeading title={`${bug.id} · ${bug.title}`} subtitle={`${bug.section} · ${tobi.state.project.name}`}>
      <Button variant="secondary" onClick={copy}><Icon name={copied ? "check" : "copy"} size="sm" />{copied ? "Copiado" : "Copiar Plantillas BDD & Quirófano"}</Button>
      <Button onClick={() => tobi.downloadMasterBugReport()}><Icon name="download" size="sm" />Exportar reporte</Button>
    </PageHeading>

    <section className="panel kv">
      <div><small>Clasificación</small><FailureCategoryBadge category={inferFailureCategory(bug)} /></div>
      <div><small>Severidad</small><Severity value={bug.severity} /></div>
      <div><small>Estado</small><StatusBadge status={bug.status} /></div>
      <div><small>Sección</small><strong>{bug.section}</strong></div>
      <div><small>Run</small><Button variant="ghost" small onClick={() => navigate("run-detail")}>{bug.runId}</Button></div>
      <div><small>Detectado por</small><strong>{bug.agent}</strong></div>
    </section>

    <div className="bug-layout">
      <div className="stack">
        <section className="panel">
          <div className="media-bar">
            <Icon name="video" size="sm" />
            <strong className="heading-sm">Reproducción del Incidente</strong>
            <span className="url-pill" style={{ marginLeft: 8 }}>{tobi.state.project.url} · {bug.section}</span>
            <Tabs value={mode} onChange={setMode} items={[{ id: "video", label: "Video Replay" }, { id: "snapshot", label: "Captura de Pantalla" }]} />
          </div>
          <div className="media" style={{ borderBottom: 0 }}>
            {mode === "video" ? (
              video ? (
                <video key={video} src={video} controls autoPlay loop muted playsInline />
              ) : (
                <div style={{ padding: 48, textAlign: "center", color: "var(--text-secondary)", fontSize: 13 }}>
                  Sin video de reproducción registrado para este incidente.
                </div>
              )
            ) : (
              screenshot ? (
                <img src={screenshot} alt={`Evidencia de ${bug.id}`} />
              ) : (
                <div style={{ padding: 48, textAlign: "center", color: "var(--text-secondary)", fontSize: 13 }}>
                  Sin captura de pantalla registrada para este incidente.
                </div>
              )
            )}
          </div>
        </section>

        <section className="panel bdd">
          <div className="bdd-title">
            <span className="label">Escenario para Reproducir</span>
            <h2 className="heading-md">{bug.title}</h2>
            <p>{bug.id} · sección {bug.section}</p>
          </div>
          <div className="bdd-step"><span className="gherkin dado">Dado que</span><p>{bug.dadoQue}</p></div>
          <div className="bdd-step"><span className="gherkin cuando">Cuando</span><p>{bug.cuando}</p></div>
          <div className="bdd-step"><span className="gherkin entonces">Entonces</span><p>{bug.entonces}</p></div>
        </section>

        <section className="panel analysis">
          <div className="panel-head">
            <h2 className="heading-sm">Diagnóstico y Causa Raíz</h2>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <FailureCategoryBadge category={inferFailureCategory(bug)} />
              <Badge tone="agent">Análisis Técnico</Badge>
            </div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 16, padding: "16px 20px" }}>
            {blocks.map((b) => (
              <div key={b.title}>
                <div className="analysis-title"><span className={`dot ${b.tone}`} /><h3 className="heading-sm">{b.title}</h3></div>
                <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--fg)", lineHeight: 1.5 }}>{b.text}</p>
              </div>
            ))}
          </div>
          {(() => {
            const heal = inferHealingCandidate(bug);
            if (!heal) return null;
            return (
              <div className="panel-foot" style={{ flexDirection: "column", alignItems: "stretch", gap: 10, background: "var(--bg-alt)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                  <strong>Auto-Healing de Selectores (Semantic Locator)</strong>
                  <Button variant="secondary" small disabled={tobi.isHealing} onClick={() => tobi.triggerSelfHeal(true)}>
                    <Icon name="spark" size="sm" />
                    {tobi.isHealing ? "Aplicando..." : "Auto-Curar Selector"}
                  </Button>
                </div>
                <div className="heal-line-remove"><span>- FRÁGIL:</span><code>{heal.fragileSelector}</code></div>
                <div className="heal-line-add"><span>+ SEMÁNTICO:</span><code>{heal.suggestedLocator}</code></div>
              </div>
            );
          })()}
        </section>
      </div>

      <aside className="panel">
        <div className="tabs-line" role="tablist">
          {([["capture", "Captura"], ["console", "Consola"], ["diag", "Solución"], ["spec", "Spec"], ["plantillas", "Plantillas BDD"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={evidence === id} className={evidence === id ? "active" : ""} onClick={() => setEvidence(id)}>{label}</button>
          ))}
        </div>
        {evidence === "capture" && (
          <div className="media">
            {screenshot ? (
              <img src={screenshot} alt={`Evidencia de ${bug.id}`} />
            ) : (
              <div style={{ padding: 48, textAlign: "center", color: "var(--text-secondary)", fontSize: 13 }}>
                Sin captura de pantalla registrada.
              </div>
            )}
          </div>
        )}
        {evidence === "console" && (
          <pre className="pre">{bug.evidence?.console_log && bug.evidence.console_log.length > 0
            ? bug.evidence.console_log.join("\n")
            : (isTobi
                ? `[Playwright] Entrar a La Oficina en http://localhost:5173\n[DevTools CDP] Escuchando bus de eventos en WebSocket 9222\n[Explorer QA] Click agente pausado\n[Telemetry] Divergencia: eventos previos no limpiados en consola`
                : "No console traces captured for this run")}</pre>
        )}
        {evidence === "diag" && (
          <div style={{ padding: 16 }}>
            {blocks.map((b) => (
              <div key={b.title} style={{ marginBottom: 14 }}>
                <strong style={{ fontSize: 13, display: "block", marginBottom: 3 }}>{b.title}</strong>
                <p style={{ margin: 0, fontSize: 13, color: "var(--text-secondary)", lineHeight: 1.5 }}>{b.text}</p>
              </div>
            ))}
            {diag.affectedFile && (
              <div style={{ marginTop: 12, paddingTop: 10, borderTop: "1px solid var(--border)" }}>
                <small className="t-muted">Archivo afectado:</small>
                <div style={{ marginTop: 2 }}><code className="mono">{diag.affectedFile}</code></div>
              </div>
            )}
          </div>
        )}
        {evidence === "spec" && <pre className="pre">{tobi.state.specs[1]?.code || tobi.state.specs[0]?.code || "// Sin spec asociado"}</pre>}
        {evidence === "plantillas" && (
          <div style={{ padding: 14, fontSize: 11, lineHeight: 1.45 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
              <strong>📋 BDD & Quirófano de Código</strong>
              <Button small variant="secondary" onClick={copy}>
                <Icon name={copied ? "check" : "copy"} size="sm" />
                {copied ? "¡Copiado!" : "Copiar"}
              </Button>
            </div>
            <pre className="pre" style={{ maxHeight: 360, overflowY: "auto", fontSize: 11, lineHeight: 1.4 }}>
              {(() => {
                const isTobiPrj = tobi.state.project.name.toLowerCase().includes("tobi");
                const isVetPrj = tobi.state.project.name.toLowerCase().includes("vet");
                const defaultIn = isTobiPrj
                  ? [diag.affectedFile || "web/src/components/OfficeView.tsx", "web/src/data/tobi-state.json"]
                  : isVetPrj
                  ? [diag.affectedFile || "web/src/pages/ClientApp.tsx"]
                  : [diag.affectedFile || "src/App.tsx"];
                const defaultOut = isTobiPrj
                  ? ["useAgentMotion.ts", "OfficeScene.tsx", "JourneyCanvas.tsx"]
                  : isVetPrj
                  ? ["web/src/context/AuthContext.tsx", "web/src/routes/ProtectedRoute.tsx", "web/src/services/api.ts"]
                  : ["package.json", "tsconfig.json", "vite.config.ts"];

                const scopeIn = (bug.diagnostic as any)?.scopeIn?.length ? (bug.diagnostic as any).scopeIn : defaultIn;
                const scopeOut = (bug.diagnostic as any)?.scopeOut?.length ? (bug.diagnostic as any).scopeOut : defaultOut;
                const affected = diag.affectedFile || scopeIn[0];
                const fix = diag.recommendedFix || "Minimal Fix estricto en el área del cerco";

                return `Esquema de Plantilla Estandarizado:
Definir el Escenario (Gherkin/BDD):
Nombre y sección (${bug.id}: ${bug.title}, sección: ${bug.section}).
Pasos para reproducir:
Dado que ${bug.dadoQue}
Cuando ${bug.cuando}
Entonces ${bug.entonces}

Protocolo Anti-Regresiones con Blindaje:
Fase 1: Identificar el escenario & Aislamiento en Capas
- Capa UI/Vista: ${affected}
- Capa Hooks/Estado: Validación y sincronización de estado reactivo
- Capa Red/Request: Verificado con DevTools CDP y Playwright MCP
- Capa Backend/API: Contratos de eventos preservados
- Capa Base de Datos / Persistencia: Estado sincronizado con el modelo de datos

Fase 2: Diseño del "Cerco de Seguridad" (Plan Mode)
1. ARCHIVOS DENTRO DEL ALCANCE: [${scopeIn.join(", ")}]
2. ARCHIVOS FUERA DEL ALCANCE: [${scopeOut.join(", ")}]
3. EVALUACIÓN DE RIESGOS: Cero roturas en componentes externos preservando contratos retrocompatibles
4. ESTRATEGIA DE FIX: ${fix}

Fase 3: Análisis de Impacto Global
- Rastreo de Referencias Cruzadas (Find-All-References)
- Preservación estricta de contratos

Fase 4: El Quirófano
- Rama: bugfix/cerco-${bug.id.toLowerCase()}
- Minimal fix verificado

Fase 5: Validación
- Testing de Tres Capas (Unitario, Regresión e Integración)
- Verificación estricta de tipos (tsc --noEmit)`;
              })()}
            </pre>
          </div>
        )}
        <div className="inspector-actions">
          <Button variant="secondary" small onClick={() => navigate("specs")}><Icon name="code" size="sm" />Abrir spec</Button>
          <Button small onClick={() => navigate("live-run")}><Icon name="play" size="sm" />Ver Live Run</Button>
        </div>
      </aside>
    </div>
  </>;
}
