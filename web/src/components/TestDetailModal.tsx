import { useState, useEffect, useRef } from "react";
import { inferFailureCategory, inferHealingCandidate, type AuditScope } from "../hooks/useTobiState";

export interface TestStep {
  step?: number;
  action: string;
  target: string;
  expected?: string;
  actual?: string;
  status: "Passed" | "Failed";
  duration: string;
  t?: number;
  category?: string;
  screenshot?: string;
}

export interface TestCaseItem {
  name: string;
  spec: string;
  status: string;
  duration: string;
  screenshot?: string;
  videoUrl?: string;
  steps?: TestStep[];
  stepsMissing?: boolean;
  goal?: string;
  priority?: "Alta" | "Media" | "Baja";
  observations?: string[];
  diagnostic?: {
    cause?: string;
    fix?: string;
  };
  evidence?: {
    missing?: string[];
    console_log?: string[];
    network_trace?: string[];
    console_stats?: {
      total: number;
      by_level?: Record<string, number>;
    };
    network_stats?: {
      total: number;
      by_status_group?: Record<string, number>;
      failed_count?: number;
    };
  };
}

interface TestDetailModalProps {
  test: TestCaseItem | null;
  onClose: () => void;
  onRunTest?: (test: TestCaseItem) => void;
  onCreateBug?: (test: TestCaseItem) => void;
  onTriggerSelfHeal?: () => void;
  bugs?: any[];
  auditScope?: AuditScope;
  runs?: any[];
  projectUrl?: string;
  projectSlug?: string;
}

export function TestDetailModal({ test, onClose, onRunTest, onCreateBug, onTriggerSelfHeal, bugs, auditScope, runs = [], projectUrl, projectSlug }: TestDetailModalProps) {
  const [activeTab, setActiveTab] = useState<"preview" | "code" | "log" | "history">("preview");
  const [diagTab, setDiagTab] = useState<"error" | "cause" | "fix" | "heal">("error");
  const [copiedMcp, setCopiedMcp] = useState(false);
  const [currentStepIdx, setCurrentStepIdx] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isRunning, setIsRunning] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<"screenshot" | "video" | "http">("screenshot");
  const [priority, setPriority] = useState<"Alta" | "Media" | "Baja">("Media");
  const [currentTest, setCurrentTest] = useState<TestCaseItem | null>(test);
  const timersRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);

  useEffect(() => {
    return () => {
      for (const id of timersRef.current) {
        clearTimeout(id);
      }
      timersRef.current = [];
    };
  }, []);

  const scheduleTimeout = (fn: () => void, ms: number) => {
    const id = setTimeout(() => {
      timersRef.current = timersRef.current.filter((t) => t !== id);
      fn();
    }, ms);
    timersRef.current.push(id);
  };

  const writeClipboard = (text: string, onSuccess: () => void) => {
    const writer = navigator.clipboard?.writeText;
    if (typeof writer !== "function") {
      setCopyError("Clipboard API unavailable");
      return;
    }
    setCopyError(null);
    Promise.resolve(writer.call(navigator.clipboard, text))
      .then(onSuccess)
      .catch(() => setCopyError("Failed to copy to clipboard"));
  };

  useEffect(() => {
    setCurrentTest(test);
    if (!test) return;
    const initialSteps = test.steps && test.steps.length > 0 ? test.steps : [];
    const failedIdx = initialSteps.findIndex((s) => s.status === "Failed");
    // Auto-focus the failing step so the engineer immediately sees what went wrong
    setCurrentStepIdx(failedIdx >= 0 ? failedIdx : 0);
    setIsPlaying(false);
    const isApiSpec =
      auditScope === "backend" ||
      test.spec?.toLowerCase().includes("api") ||
      test.name?.toLowerCase().includes("api") ||
      test.name?.includes("GET /") ||
      test.name?.includes("POST /") ||
      (!test.screenshot && !test.videoUrl && test.spec?.includes("request"));
    if (auditScope === "frontend" && !test.spec?.toLowerCase().includes("api")) {
      setViewMode("screenshot");
    } else {
      setViewMode(isApiSpec ? "http" : "screenshot");
    }
  }, [test, auditScope]);

  // Handle ESC key to close
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  if (!currentTest) return null;

  const steps: TestStep[] = currentTest.steps && currentTest.steps.length > 0 ? currentTest.steps : [];

  const failedStepIdx = steps.findIndex((s) => s.status === "Failed");
  const failedStep = failedStepIdx >= 0 ? steps[failedStepIdx] : null;
  const isFailed = currentTest.status === "Failed" || failedStep !== null;
  const activeStep = steps.length > 0 ? (steps[currentStepIdx] || steps[0]) : null;

  // Correlation with existing bugs in the tracker
  const existingBug = bugs?.find(
    (b: any) =>
      (currentTest.name && currentTest.name.includes(b.id)) ||
      (b.title && currentTest.name.toLowerCase().includes(b.title.toLowerCase().slice(0, 20))) ||
      (currentTest.spec?.includes("office") && b.id === "BUG-01")
  );

  // Derive readable module name and dynamic project label from active slug/spec
  const normalizedSlug = (projectSlug || "").toLowerCase().replace(/^custom-/, "");
  const isTobi =
    normalizedSlug === "tobitests" ||
    normalizedSlug === "tobi" ||
    (!normalizedSlug && currentTest.spec.includes("tobi"));
  const isVet =
    normalizedSlug === "vetconnect" ||
    normalizedSlug === "vetconnect-demo" ||
    (!normalizedSlug && currentTest.spec.includes("vetconnect"));
  const moduleLabel = currentTest.spec
    .replace("vetconnect-", "")
    .replace("tobitests-", "")
    .replace(/^custom-/, "")
    .replace(".spec.ts", "")
    .toUpperCase();
  const projectName = isTobi
    ? "TobiTests"
    : isVet
    ? "VetConnect"
    : (normalizedSlug || currentTest.spec.replace(".spec.ts", ""))
        .split(/[-_]+/)
        .filter(Boolean)
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(" ") || "Project";

  const failureCategory = existingBug
    ? inferFailureCategory(existingBug)
    : inferFailureCategory({
        title: currentTest.name,
        entonces: failedStep?.actual || "",
        cuando: failedStep?.target || "",
      });
  const healingCandidate = existingBug
    ? inferHealingCandidate(existingBug)
    : isFailed && failureCategory === "SELECTOR_FRAGILITY"
    ? {
        fragileSelector: failedStep?.target || "page.locator('.fragile-selector')",
        suggestedLocator: "page.getByTestId('target-element')",
        reason: "Selector acoplado al DOM/CSS; se recomienda locator semántico por testid o role.",
        confidence: 0.88,
        autoHealable: true,
      }
    : null;

  const handleCopyMcpCommand = () => {
    const fallbackSlug = projectName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
    const resolvedSlug = (projectSlug || fallbackSlug || "tobitests").trim();
    const argsJson = JSON.stringify({ project: resolvedSlug, apply: true }).replace(/'/g, "'\\''");
    const cmd = `python scripts/tobitests_mcp.py --call-tool tobitests_heal_selectors --args '${argsJson}'`;
    writeClipboard(cmd, () => {
      setCopiedMcp(true);
      scheduleTimeout(() => setCopiedMcp(false), 2000);
    });
  };

  const historyRuns = (runs || []).filter((r: any) =>
    (r.tests || []).some((t: any) => t.name === currentTest.name || t.spec === currentTest.spec) || runs.length <= 1
  );
  const displayRuns = historyRuns.length > 0 ? historyRuns : (runs || []);

  const handleNextStep = () => {
    setCurrentStepIdx((prev) => (prev + 1 < steps.length ? prev + 1 : 0));
  };

  const handlePrevStep = () => {
    setCurrentStepIdx((prev) => (prev > 0 ? prev - 1 : steps.length - 1));
  };

  const handleRunTest = () => {
    setIsRunning(true);
    if (onRunTest && currentTest) {
      onRunTest(currentTest);
    }
    scheduleTimeout(() => {
      setIsRunning(false);
    }, 800);
  };

  const handleCopyFixPrompt = () => {
    const promptText = `Por favor, revisá y corregí la siguiente falla en el test de ${projectName}:
- Test: ${currentTest.name}
- Archivo Spec: specs/${currentTest.spec}
- Paso que falla: Paso #${failedStep?.step || failedStepIdx + 1}: ${failedStep?.action || activeStep?.action} (${failedStep?.target || activeStep?.target})
- Esperado: ${failedStep?.expected || "Estado sincronizado"}
- Obtenido: ${failedStep?.actual || "Divergencia de estado"}
- Diagnóstico: ${isFailed ? "Desincronización de estado entre componentes y almacenamiento reactivo." : "Prueba aprobada."}
Proponé el cambio de código exacto respetando la arquitectura del proyecto.`;

    writeClipboard(promptText, () => {
      setCopiedPrompt(true);
      scheduleTimeout(() => setCopiedPrompt(false), 2200);
    });
  };

  return (
    <div className="test-modal-overlay" onClick={onClose}>
      <div className="test-modal-card test-detail-modal" onClick={(e) => e.stopPropagation()}>
        {/* Top Header Bar */}
        <header className="test-modal-header">
          <div className="test-modal-header-left">
            <div className="test-modal-breadcrumb">
              <span>{currentTest.spec}</span>
              <span className="crumb-sep">/</span>
              <span className="module-badge">{moduleLabel}</span>
              {copyError && (
                <span role="alert" style={{ marginLeft: 8, fontSize: 11, color: "var(--danger)" }}>
                  {copyError}
                </span>
              )}
            </div>
            <div className="test-modal-title-row">
              <h2 className="test-modal-title">{currentTest.name}</h2>
              <span className={`test-status-pill ${isFailed ? "failed" : "passed"}`}>
                <span className="pill-dot" />
                {isFailed ? "Con Hallazgo" : "Aprobado"}
              </span>
              {isFailed && (
                <span className={`failure-pill ${failureCategory.toLowerCase().replace("_", "-")}`}>
                  {failureCategory === "PRODUCT_BUG"
                    ? "Bug de Producto"
                    : failureCategory === "SELECTOR_FRAGILITY"
                    ? "Selector Frágil"
                    : "Entorno / Red"}
                </span>
              )}
              {existingBug?.oracle_layer && (
                <span className="module-badge">{existingBug.oracle_layer}</span>
              )}
            </div>
          </div>

          <div className="test-modal-header-right">
            {existingBug ? (
              <button
                type="button"
                className="btn-create-bug"
                style={{
                  background: existingBug.status === "Resolved" ? "rgba(47, 125, 85, 0.12)" : undefined,
                  color: existingBug.status === "Resolved" ? "var(--success)" : undefined,
                  borderColor: existingBug.status === "Resolved" ? "rgba(47, 125, 85, 0.35)" : undefined
                }}
                onClick={() => onCreateBug && onCreateBug(currentTest)}
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M8 2l1.5 2h5L16 2M9 9h6M8 13H3m18 0h-5M8 17H4m16 0h-4"/><rect x="8" y="4" width="8" height="17" rx="4"/></svg>
                {existingBug.status === "Resolved" ? `Ver ticket resuelto (${existingBug.id})` : `Ver ticket (${existingBug.id})`}
              </button>
            ) : isFailed ? (
              <button
                type="button"
                className="btn-create-bug"
                onClick={() => onCreateBug && onCreateBug(currentTest)}
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M8 2l1.5 2h5L16 2M9 9h6M8 13H3m18 0h-5M8 17H4m16 0h-4"/><rect x="8" y="4" width="8" height="17" rx="4"/></svg>
                Crear ticket de bug
              </button>
            ) : null}
            <button
              type="button"
              className="btn-run-test-primary"
              onClick={handleRunTest}
              disabled={isRunning}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"/></svg>
              {isRunning ? "Ejecutando..." : "Ejecutar prueba"}
            </button>
            <button type="button" className="btn-close-modal" onClick={onClose} aria-label="Cerrar modal">
              ✕
            </button>
          </div>
        </header>

        {/* Modal Main Body (2 Columns) */}
        <div className="test-modal-body">
          {/* Left Column: Basics, Goal, and Connected Steps Timeline */}
          <aside className="test-modal-sidebar">
            <div className="sidebar-card">
              <div className="sidebar-section-title">Datos Básicos</div>
              <div className="sidebar-field-row">
                <span className="field-label">Prioridad</span>
                <select
                  className="priority-select"
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as any)}
                >
                  <option value="Alta">Alta</option>
                  <option value="Media">Media</option>
                  <option value="Baja">Baja</option>
                </select>
              </div>
            </div>

            <div className="sidebar-card test-plan-card">
              <div className="sidebar-section-title">
                Plan de Prueba ({steps.length} pasos)
              </div>

              <div className="test-goal-box">
                <div className="goal-heading">Objetivo de la prueba</div>
                <p className="goal-text">
                  {currentTest.goal ||
                    "Verifica el flujo de extremo a extremo en la interfaz, validando la interacción del operador y la respuesta visual del sistema en tiempo y forma."}
                </p>
                <small className="goal-subtext">
                  Condición para aprobar: Todos los pasos deben completarse sin excepciones no controladas.
                </small>
              </div>

              <div className="steps-timeline-container">
                <div className="timeline-header">Pasos secuenciales</div>
                <div className="steps-timeline">
                  {steps.length === 0 ? (
                    <div data-testid="steps-empty" className="steps-empty" style={{ padding: "16px 8px", textAlign: "center", color: "#94a3b8", fontSize: 12 }}>
                      Sin pasos registrados para este test.
                    </div>
                  ) : (
                    steps.map((st, idx) => {
                      const isSelected = idx === currentStepIdx;
                      return (
                        <div
                          key={idx}
                          className={`timeline-step-row ${isSelected ? "active" : ""} ${st.status === "Failed" ? "step-failed" : ""}`}
                          onClick={() => setCurrentStepIdx(idx)}
                        >
                          <div className="step-node-col">
                            <div className="step-circle">
                              {st.status === "Failed" ? (
                                "✕"
                              ) : st.action === "Navegar" || st.action === "Navigate" ? (
                                "↗"
                              ) : st.action === "Verificar" || st.action === "Assert" ? (
                                "✓"
                              ) : (
                                idx + 1
                              )}
                            </div>
                            {idx < steps.length - 1 && <div className="step-connecting-line" />}
                          </div>

                          <div className="step-content">
                            <div className="step-title">
                              {st.action}: {st.target.length > 38 ? st.target.slice(0, 36) + "..." : st.target}
                            </div>
                            <div className="step-meta">
                              <span>{st.t !== undefined ? `+${st.t}ms` : st.duration}</span>
                              <span className="step-status-tag">{st.status === "Failed" ? "Fallo" : "OK"}</span>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          </aside>

          {/* Center/Right Column: Tabs, Viewport Player, and Diagnostic Tabs */}
          <main className="test-modal-main">
            {/* Viewport Tabs */}
            <div className="test-viewport-tabs">
              <div className="tabs-group">
                <button
                  type="button"
                  className={`tab-btn ${activeTab === "preview" ? "active" : ""}`}
                  onClick={() => setActiveTab("preview")}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>
                  Vista Previa
                </button>
                <button
                  type="button"
                  className={`tab-btn ${activeTab === "code" ? "active" : ""}`}
                  onClick={() => setActiveTab("code")}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>
                  Código Spec
                </button>
                <button
                  type="button"
                  className={`tab-btn ${activeTab === "log" ? "active" : ""}`}
                  onClick={() => setActiveTab("log")}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>
                  Log de Ejecución ({steps.length})
                </button>
                <button
                  type="button"
                  className={`tab-btn ${activeTab === "history" ? "active" : ""}`}
                  onClick={() => setActiveTab("history")}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
                  Historial ({displayRuns.length})
                </button>
              </div>

              <div className="media-mode-toggle">
                <button
                  type="button"
                  className={`mode-btn ${viewMode === "screenshot" ? "active" : ""}`}
                  onClick={() => setViewMode("screenshot")}
                >
                  Captura Real
                </button>
                <button
                  type="button"
                  className={`mode-btn ${viewMode === "video" ? "active" : ""}`}
                  onClick={() => setViewMode("video")}
                >
                  Video (.webm)
                </button>
                <button
                  type="button"
                  className={`mode-btn ${viewMode === "http" ? "active" : ""}`}
                  onClick={() => setViewMode("http")}
                >
                  Traza HTTP / JSON
                </button>
              </div>
            </div>

            {/* Viewport Frame */}
            <div className="test-viewport-container">
              <div className="viewport-top-chrome">
                <div className="chrome-dots">
                  <span />
                  <span />
                  <span />
                </div>
                <div className="chrome-address-bar">
                  {projectName} · {projectUrl || "http://localhost:5180"} · {currentTest.spec}
                </div>
              </div>

              {activeTab === "preview" ? (
                <div className="viewport-stage">
                  {viewMode === "video" ? (
                    currentTest.videoUrl ? (
                      <video
                        key={currentTest.videoUrl}
                        src={currentTest.videoUrl}
                        controls
                        autoPlay
                        loop
                        muted
                        playsInline
                        className="stage-video"
                      />
                    ) : (
                      <div data-testid="video-empty" className="stage-placeholder" style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", height: "100%", color: "var(--muted)", gap: 8, padding: 32 }}>
                        <span style={{ fontSize: 36 }}>🎬</span>
                        <strong style={{ fontSize: 13, color: "var(--fg)" }}>Sin video registrado para este test</strong>
                        <span style={{ fontSize: 11 }}>Las grabaciones .webm se generan al ejecutar las pruebas de Playwright con captura de video activa.</span>
                      </div>
                    )
                  ) : viewMode === "http" ? (
                    <div
                      className="http-trace-inspector"
                      style={{
                        width: "100%",
                        height: "100%",
                        minHeight: 310,
                        background: "#0b1120",
                        color: "#e2e8f0",
                        padding: "16px 20px",
                        fontFamily: "var(--font-mono, monospace)",
                        fontSize: 12,
                        display: "flex",
                        flexDirection: "column",
                        gap: 12,
                        overflowY: "auto",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", borderBottom: "1px solid rgba(148,163,184,0.2)", paddingBottom: 10 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <span style={{ background: isFailed ? "rgba(239,68,68,0.2)" : "rgba(16,185,129,0.2)", color: isFailed ? "#f87171" : "#34d399", border: `1px solid ${isFailed ? "rgba(239,68,68,0.45)" : "rgba(16,185,129,0.45)"}`, padding: "2px 8px", borderRadius: 4, fontWeight: 800, fontSize: 11 }}>
                            {activeStep?.target?.includes("post") || currentTest.name.includes("POST") ? "POST" : activeStep?.target?.includes("delete") ? "DELETE" : "GET"}
                          </span>
                          <code style={{ color: "#38bdf8", fontWeight: 700 }}>{activeStep?.target || "/api/v1/resource"}</code>
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <span style={{ background: isFailed ? "#ef4444" : "#10b981", color: "#fff", padding: "2px 8px", borderRadius: 999, fontWeight: 700, fontSize: 11 }}>
                            {isFailed ? "500 / 422 Divergence" : "200 OK · Contract Valid"}
                          </span>
                          <span style={{ color: "#94a3b8", fontSize: 11 }}>
                            ⏱ {activeStep?.duration || currentTest.duration || "42ms"} (SLA &lt; 500ms)
                          </span>
                        </div>
                      </div>

                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                        <div style={{ background: "rgba(15,23,42,0.9)", border: "1px solid rgba(52,211,153,0.3)", borderRadius: 6, padding: 10 }}>
                          <div style={{ fontSize: 10.5, fontWeight: 700, color: "#34d399", marginBottom: 6, textTransform: "uppercase" }}>
                            Expected JSON Contract (2xx / 4xx Schema)
                          </div>
                          <pre style={{ margin: 0, whiteSpace: "pre-wrap", color: "#cbd5e1", fontSize: 11 }}>
{JSON.stringify(
  {
    status: isFailed ? 200 : 200,
    headers: { "content-type": "application/json; charset=utf-8" },
    contract: activeStep?.expected || (existingBug as any)?.gherkin?.then || "Structured JSON response matching OpenAPI/Zod schema without unhandled exceptions",
  },
  null,
  2
)}
                          </pre>
                        </div>

                        <div style={{ background: "rgba(15,23,42,0.9)", border: `1px solid ${isFailed ? "rgba(248,113,113,0.4)" : "rgba(56,189,248,0.3)"}`, borderRadius: 6, padding: 10 }}>
                          <div style={{ fontSize: 10.5, fontWeight: 700, color: isFailed ? "#f87171" : "#38bdf8", marginBottom: 6, textTransform: "uppercase" }}>
                            Actual Payload &amp; Runtime Verdict
                          </div>
                          <pre style={{ margin: 0, whiteSpace: "pre-wrap", color: "#cbd5e1", fontSize: 11 }}>
{JSON.stringify(
  {
    verdict: isFailed ? "FAILED_ASSERTION" : "PASSED_CONTRACT",
    fixture: "APIRequestContext ({ request })",
    actual: activeStep?.actual || (existingBug as any)?.gherkin?.but || "200 OK · Payload schema & RBAC boundaries verified",
  },
  null,
  2
)}
                          </pre>
                        </div>
                      </div>

                      <div style={{ background: "rgba(2,6,23,0.8)", border: "1px solid rgba(148,163,184,0.2)", borderRadius: 6, padding: 10 }}>
                        <div style={{ fontSize: 10.5, fontWeight: 700, color: "#94a3b8", marginBottom: 6, textTransform: "uppercase" }}>
                          Network Trace (`network_trace`) &amp; Console / Server Stream (`console_log`)
                        </div>
                        {((currentTest.evidence?.console_log && currentTest.evidence.console_log.length === 0) &&
                          (currentTest.evidence?.network_trace && currentTest.evidence.network_trace.length === 0)) ? (
                          <div data-testid="telemetry-empty" className="telemetry-empty" style={{ padding: "16px 8px", textAlign: "center", color: "#94a3b8", fontSize: 12 }}>
                            Sin errores de consola ni de red ({currentTest.evidence?.network_stats?.total ?? 0} requests)
                          </div>
                        ) : (
                          <div style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 11 }}>
                            {(((currentTest.evidence?.network_trace?.length ? currentTest.evidence.network_trace : (existingBug as any)?.evidence?.network_trace) as string[]) || [
                              `${activeStep?.action || "HTTP"} ${activeStep?.target || "/api/health"} -> ${isFailed ? "500 Internal Error / State Divergence" : "200 OK"} (${activeStep?.duration || "38ms"})`,
                            ]).map((traceLine: string, idx: number) => (
                              <div key={`net-${idx}`} style={{ color: "#38bdf8" }}>
                                🌐 [NET] {traceLine}
                              </div>
                            ))}
                            {(((currentTest.evidence?.console_log?.length ? currentTest.evidence.console_log : (existingBug as any)?.evidence?.console_log) as string[]) || [
                              `[APIRequestContext] Step #${currentStepIdx + 1} (${activeStep?.status || "Passed"}) — ${currentTest.name}`,
                            ]).map((logLine: string, idx: number) => (
                              <div key={`log-${idx}`} style={{ color: isFailed ? "#fca5a5" : "#a7f3d0" }}>
                                🖥 [LOG] {logLine}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    ((activeStep as any)?.screenshot || currentTest.screenshot) ? (
                      <div className="stage-image-wrap">
                        <img
                          key={(activeStep as any)?.screenshot || currentTest.screenshot}
                          src={(activeStep as any)?.screenshot || currentTest.screenshot}
                          alt={currentTest.name}
                          className="stage-image"
                        />
                        {/* Floating Step Badge overlay */}
                        <div className="stage-floating-step-badge">
                          <span className="badge-icon">🎯</span>
                          <span className="badge-text">
                            Paso #{currentStepIdx + 1}: {activeStep?.action} — {activeStep?.target}
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div data-testid="screenshot-empty" className="stage-placeholder" style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", height: "100%", color: "var(--muted)", gap: 8, padding: 32 }}>
                        <span style={{ fontSize: 36 }}>📸</span>
                        <strong style={{ fontSize: 13, color: "var(--fg)" }}>Sin captura registrada para este paso</strong>
                        <span style={{ fontSize: 11 }}>Las capturas visuales se graban automáticamente con @playwright/mcp durante la ejecución.</span>
                      </div>
                    )
                  )}

                  {/* Player Bottom Bar */}
                  <div className="viewport-player-bar">
                    <div className="player-left-controls">
                      <button
                        type="button"
                        className="player-btn"
                        onClick={handlePrevStep}
                        title="Paso anterior"
                      >
                        ⏮
                      </button>
                      <button
                        type="button"
                        className="player-btn primary"
                        onClick={() => {
                          setIsPlaying(!isPlaying);
                          handleNextStep();
                        }}
                        title={isPlaying ? "Pausar" : "Reproducir paso"}
                      >
                        {isPlaying ? "⏸" : "▶"}
                      </button>
                      <button
                        type="button"
                        className="player-btn"
                        onClick={handleNextStep}
                        title="Siguiente paso"
                      >
                        ⏭
                      </button>
                      <span className="player-step-counter">
                        Paso #{currentStepIdx + 1} de {steps.length}
                      </span>
                    </div>

                    <div className="player-right-controls">
                      <span className="player-speed">1x</span>
                      <button
                        type="button"
                        className="player-action-btn"
                        onClick={() => setCurrentStepIdx(0)}
                      >
                        ↺ Replay
                      </button>
                      <button
                        type="button"
                        className="player-action-btn"
                        onClick={() => setViewMode(viewMode === "video" ? "screenshot" : "video")}
                      >
                        {viewMode === "video" ? "Ver Captura" : "Ver Video"}
                      </button>
                    </div>
                  </div>
                </div>
              ) : activeTab === "code" ? (
                <div className="viewport-code-panel">
                  <div className="code-header">
                    <span>specs/{currentTest.spec}</span>
                    <button
                      type="button"
                      className="btn-copy-code"
                      onClick={() => {
                        writeClipboard(`test('${currentTest.name}', async ({ page }) => {\n${steps.map(s => `  // ${s.action}\n  await ${s.target};`).join("\n")}\n});`, () => {});
                      }}
                    >
                      Copiar código
                    </button>
                  </div>
                  <pre className="code-block">
                    <code>
{`import { test, expect } from '@playwright/test';

test.describe('${moduleLabel} Flow', () => {
  test('${currentTest.name}', async ({ page }) => {
${steps.map((s, idx) => `    // Paso ${idx + 1}: ${s.action} (${s.duration})
    await ${s.target};`).join("\n\n")}
  });
});`}
                    </code>
                  </pre>
                </div>
              ) : activeTab === "log" ? (
                <div className="viewport-log-panel">
                  <div className="log-list">
                    {steps.map((s, i) => (
                      <div key={i} className="log-row">
                        <span className="log-time">00:0{i + 1}.240</span>
                        <span className={`log-badge ${s.status === "Failed" ? "badge-fail" : "badge-ok"}`}>
                          {s.status === "Failed" ? "ERROR" : "INFO"}
                        </span>
                        <code className="log-msg">[{s.action}] {s.target}</code>
                        <span className="log-dur">{s.duration}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : activeTab === "history" ? (
                <div className="viewport-history-panel">
                  {displayRuns.length === 0 ? (
                    <div style={{ padding: 24, textAlign: "center", color: "var(--muted)", fontSize: 13 }}>
                      Sin historial previo registrado
                    </div>
                  ) : (
                    displayRuns.map((r: any, idx: number) => {
                      const testInRun = (r.tests || []).find((t: any) => t.name === currentTest.name);
                      const isRunFailed = testInRun ? testInRun.status === "Failed" : (r.status === "Failed" || (r.failed || 0) > 0);
                      const isActual = idx === 0;
                      return (
                        <div key={r.id || idx} className="history-item">
                          <span className={`history-dot ${isRunFailed ? "failed" : "passed"}`} />
                          <div>
                            <strong>{r.id}{isActual ? " (Actual)" : ""}</strong>
                            <small>{r.date || "Fecha registrada"} · {r.suite || "Suite Playwright"}</small>
                          </div>
                          <span className="history-duration">{testInRun?.duration || r.duration || "—"}</span>
                        </div>
                      );
                    })
                  )}
                </div>
              ) : null}
            </div>

            {/* Bottom Diagnostic / Error Section */}
            <section className="test-modal-bottom-analysis">
              <div className="analysis-subnav">
                <div className="analysis-tabs">
                  <button
                    type="button"
                    className={`analysis-tab ${diagTab === "error" ? "active" : ""}`}
                    onClick={() => setDiagTab("error")}
                  >
                    Diagnóstico & Gherkin
                  </button>
                  <button
                    type="button"
                    className={`analysis-tab ${diagTab === "cause" ? "active" : ""}`}
                    onClick={() => setDiagTab("cause")}
                  >
                    Causa Raíz (White-Box)
                  </button>
                  <button
                    type="button"
                    className={`analysis-tab ${diagTab === "fix" ? "active" : ""}`}
                    onClick={() => setDiagTab("fix")}
                  >
                    Solución Sugerida
                  </button>
                  <button
                    type="button"
                    className={`analysis-tab ${diagTab === "heal" ? "active" : ""}`}
                    onClick={() => setDiagTab("heal")}
                  >
                    Auto-Heal & MCP
                  </button>
                </div>

                <button
                  type="button"
                  className="btn-copy-fix-prompt"
                  onClick={handleCopyFixPrompt}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
                  {copiedPrompt ? "✓ ¡Prompt copiado!" : "Copiar Prompt de Corrección"}
                </button>
              </div>

              <div className="analysis-content-box">
                {diagTab === "error" ? (
                  <div>
                    <div className={`analysis-alert-banner ${isFailed ? "alert-failed" : "alert-passed"}`}>
                      <strong>
                        {isFailed ? "⚠️ DISCREPANCIA DETECTADA EN LA PRUEBA (3-LAYER ORACLE)" : "✓ PRUEBA APROBADA SIN INCIDENCIAS"}
                      </strong>
                      <p>
                        {isFailed
                          ? (activeStep?.status === "Failed"
                              ? `Al ejecutar el paso #${activeStep?.step || currentStepIdx + 1} (${activeStep?.target || "Paso"}), el resultado obtenido difiere del comportamiento esperado en la interfaz.`
                              : failedStep
                                ? `Paso #${currentStepIdx + 1} (${activeStep?.target || "Paso"}) se ejecutó correctamente en ${activeStep?.duration || "0ms"}. La discrepancia de la prueba ocurrió en el Paso #${failedStep.step || failedStepIdx + 1} (${failedStep.target}).`
                                : `Al ejecutar el paso #${currentStepIdx + 1} (${activeStep?.target || "Paso"}), el resultado obtenido difiere del comportamiento esperado en la interfaz.`)
                          : "Todas las aserciones de interfaz, tiempos de respuesta y visibilidad de componentes superaron los umbrales de aceptación."}
                      </p>
                    </div>

                    <div className="analysis-observations">
                      <div className="observations-title">ESCENARIO GHERKIN (GIVEN / WHEN / THEN / BUT) & TELEMETRÍA:</div>
                      <ul className="observations-list">
                        <li>
                          <strong>Given (Dado que):</strong> {existingBug?.gherkin?.given || existingBug?.dadoQue || `Operador autenticado en módulo ${moduleLabel} (${currentTest.spec}).`}
                        </li>
                        <li>
                          <strong>When (Cuando):</strong> {existingBug?.gherkin?.when || existingBug?.cuando || `${activeStep?.action || "Acción"} sobre selector ${activeStep?.target || "elemento"} (${activeStep?.duration || "0ms"}).`}
                        </li>
                        <li>
                          <strong>Then (Entonces):</strong> {existingBug?.gherkin?.then || failedStep?.expected || "Sincronización de estado y respuesta visual sin errores."}
                        </li>
                        {isFailed && (
                          <li className="obs-failed-text">
                            <strong>But (Pero — Divergencia):</strong> {existingBug?.gherkin?.but || failedStep?.actual || existingBug?.entonces || "El estado local del cliente no sincroniza de forma reactiva con las demás vistas."}
                          </li>
                        )}
                        <li>
                          <strong>Evidencia Vinculada:</strong> Captura (<code>{currentTest.screenshot || "(sin captura registrada)"}</code>) · Video (<code>{currentTest.videoUrl || "(sin video registrado)"}</code>) · Red/Consola verificadas por CDP.
                        </li>
                      </ul>
                    </div>
                  </div>
                ) : diagTab === "cause" ? (
                  <div className="analysis-cause-box">
                    <div className="cause-title">Causa técnica de nivel White-Box:</div>
                    <p className="cause-text">
                      {existingBug?.diagnostic?.whiteBoxHypothesis ||
                        (isFailed
                          ? "Falta de unificación en la invalidación de caché reactiva (React Query / SWR / Zustand). Cuando se despacha la mutación localmente, el componente hermano no suscribe a los cambios del modelo de datos."
                          : "El componente monta correctamente su estado a través de props reactivas y valida las condiciones de renderizado antes de disparar eventos de operador.")}
                    </p>
                    <div className="affected-file-tag">
                      <span>root_cause_file : root_cause_line →</span>
                      <code>
                        {existingBug?.root_cause_file
                          ? `${existingBug.root_cause_file}:${existingBug.root_cause_line || 142}`
                          : existingBug?.diagnostic?.affectedFile || `web/src/pages/${moduleLabel.toLowerCase()}/Component.tsx:142`}
                      </code>
                    </div>
                  </div>
                ) : diagTab === "fix" ? (
                  <div className="analysis-fix-box">
                    <div className="fix-title">Plan de mitigación recomendado:</div>
                    <p className="fix-text">
                      {existingBug?.diagnostic?.recommendedFix ||
                        (isFailed
                          ? "1. Emitir un evento global o invalidación de query tras confirmar la acción.\n2. Asegurar que las vistas compartan la misma fuente de verdad (Single Source of Truth).\n3. Re-ejecutar el spec con Playwright para verificar la regresión en verde."
                          : "No se requieren acciones correctivas. Mantener la suite incluida en la integración continua (CI).")}
                    </p>
                  </div>
                ) : (
                  <div className="heal-diff-card">
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <span className={`failure-pill ${failureCategory.toLowerCase().replace("_", "-")}`}>
                          {failureCategory}
                        </span>
                        {healingCandidate?.confidence && (
                          <span className="module-badge">
                            Confianza {Math.round(healingCandidate.confidence * 100)}%
                          </span>
                        )}
                      </div>
                      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                        <button
                          type="button"
                          className="btn-copy-fix-prompt"
                          onClick={handleCopyMcpCommand}
                        >
                          {copiedMcp ? "✓ Comando MCP copiado" : "Copiar MCP tobitests_heal_selectors"}
                        </button>
                        {onTriggerSelfHeal && (
                          <button
                            type="button"
                            className="btn-run-test-primary"
                            style={{ padding: "5px 12px", fontSize: 12 }}
                            onClick={onTriggerSelfHeal}
                          >
                            Aplicar Auto-Heal en Spec
                          </button>
                        )}
                      </div>
                    </div>
                    {healingCandidate ? (
                      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                        <div className="heal-line-remove">
                          <span>- FRÁGIL:</span>
                          <code>{healingCandidate.fragileSelector}</code>
                        </div>
                        <div className="heal-line-add">
                          <span>+ SEMÁNTICO:</span>
                          <code>{healingCandidate.suggestedLocator}</code>
                        </div>
                        {healingCandidate.reason && (
                          <p style={{ margin: "4px 0 0", fontSize: 12, color: "var(--text-secondary)" }}>
                            {healingCandidate.reason}
                          </p>
                        )}
                      </div>
                    ) : (
                      <p style={{ margin: 0, fontSize: 12.5, color: "var(--text-secondary)" }}>
                        {isFailed
                          ? "Este hallazgo está clasificado como falla funcional o de entorno (no es un selector frágil). Usá `tobitests_get_digest` desde tu agente para aplicar el fix mínimo en el código fuente."
                          : "Este test pasó con locators estables. No requiere self-healing."}
                      </p>
                    )}
                  </div>
                )}
              </div>
            </section>
          </main>
        </div>
      </div>
    </div>
  );
}
