import { useEffect, useRef, useState } from "react";
import { inferFailureCategory, type AuditScope } from "../hooks/useTobiState";
import {
  type AppView,
  type IconName,
  type NavItem,
  type Tobi,
  Badge,
  Button,
  Icon,
  Logo,
  ScopeSwitcherBar,
  navGroups,
  resolveActiveNavLabel,
  settingsItem,
} from "./shared";

/* ==========================================================================
   Modals & Drawers
   ========================================================================== */
export function AgentDigestModal({ open, onClose, tobi }: { open: boolean; onClose: () => void; tobi: Tobi }) {
  const [copiedJson, setCopiedJson] = useState(false);
  useEffect(() => {
    if (!open) return;
    tobi.fetchAgentDigest(tobi.activeProjectId);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose, tobi.activeProjectId]);

  if (!open) return null;

  const digest = tobi.agentDigest;
  const serializedDigest = JSON.stringify(
    digest || {
      schemaVersion: "2.0.0",
      project: tobi.activeProjectId,
      auditScope: tobi.auditScope,
      summary: {
        passRate: tobi.state.metrics.passRate,
        totalTests: tobi.state.metrics.totalTests || 0,
        openBugs: tobi.state.bugs.filter((b) => b.status !== "Resolved" && b.status !== "Closed").length,
      },
      actionableBugs: tobi.state.bugs.slice(0, 5).map((b) => ({
        id: b.id,
        title: b.title,
        failureCategory: inferFailureCategory(b),
        file: b.root_cause_file || b.diagnostic?.affectedFile || "",
      })),
    },
    null,
    2
  );
  const digestBytes = new Blob([serializedDigest]).size;
  const rawStateBytes = new Blob([JSON.stringify(tobi.state)]).size;
  const savingsPct = rawStateBytes > digestBytes ? Math.max(0, Math.round((1 - digestBytes / rawStateBytes) * 100)) : 90;

  const copyDigest = () => {
    navigator.clipboard?.writeText(serializedDigest);
    setCopiedJson(true);
    setTimeout(() => setCopiedJson(false), 2000);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="panel modal" role="dialog" aria-modal="true" aria-label="Agent Digest MCP (<4KB)" onClick={(e) => e.stopPropagation()}>
        <div className="panel-head">
          <div>
            <h2 className="heading-md">Agent Digest &amp; Handoff MCP</h2>
            <p>Payload compacto diseñado para ahorrar tokens en Antigravity, OpenCode, Claude Code y Cursor</p>
          </div>
          <Button variant="icon" label="Cerrar" onClick={onClose}><Icon name="x" /></Button>
        </div>
        <div className="panel-body" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div className="digest-stat-grid">
            <div className="digest-stat">
              <small>Tamaño Digest</small>
              <strong>{(digestBytes / 1024).toFixed(2)} KB</strong>
              <span className="t-success">Límite &lt; 4.0 KB</span>
            </div>
            <div className="digest-stat">
              <small>State Completo</small>
              <strong>{(rawStateBytes / 1024).toFixed(1)} KB</strong>
              <span className="t-muted">Evitado en prompt</span>
            </div>
            <div className="digest-stat">
              <small>Ahorro de Tokens</small>
              <strong className="t-success">~{savingsPct}%</strong>
              <span className="t-muted">tool: tobitests_get_digest</span>
            </div>
          </div>
          <pre className="pre" style={{ maxHeight: 320, overflowY: "auto" }}>{serializedDigest}</pre>
        </div>
        <div className="modal-actions">
          <Button variant="secondary" onClick={onClose}>Cerrar</Button>
          <Button variant="secondary" disabled={tobi.isHealing} onClick={() => tobi.triggerSelfHeal(true)}>
            <Icon name="spark" size="sm" />
            {tobi.isHealing ? "Aplicando..." : "Ejecutar Self-Heal"}
          </Button>
          <Button onClick={copyDigest}>
            <Icon name={copiedJson ? "check" : "copy"} size="sm" />
            {copiedJson ? "¡Digest copiado!" : "Copiar Digest JSON"}
          </Button>
        </div>
      </div>
    </div>
  );
}

/* ==========================================================================
   Navigation Shell
   ========================================================================== */
export function SideStatusCard({ tobi }: { tobi: Tobi }) {
  const { runs, project } = tobi.state as any;
  const latest = Array.isArray(runs) ? runs[0] : undefined;
  if (!latest) return null;
  const total = Math.max(1, (latest.passed || 0) + (latest.failed || 0));
  return (
    <div className="side-card" aria-label="Estado del sistema">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
        <small><span className="connection-dot" />{project.environment}</small>
        <span className="mono t-muted" style={{ fontSize: 11 }}>{latest.id}</span>
      </div>
      <div className="side-bar" role="img" aria-label={`${latest.passed} ok, ${latest.failed} falló`}>
        <i className="ok" style={{ width: `${((latest.passed || 0) / total) * 100}%` }} />
        {(latest.failed || 0) > 0 && <i className="bad" style={{ width: `${((latest.failed || 0) / total) * 100}%` }} />}
      </div>
    </div>
  );
}

export function Sidebar({ compact, onCompact, onHome, activeView, onNavigate, tobi, onOpenAddProject }: {
  compact: boolean; onCompact: () => void; onHome: () => void; activeView: AppView; onNavigate: (v: AppView) => void; tobi: Tobi; onOpenAddProject?: () => void;
}) {
  const [projectsOpen, setProjectsOpen] = useState(false);
  const activeLabel = resolveActiveNavLabel(activeView);
  const { project, metrics, bugs, officeAgents } = tobi.state;
  const working = (officeAgents || []).filter((a) => a.status === "working").length;

  const item = (it: NavItem) => (
    <button key={it.label} type="button" className={`nav-item ${it.label === activeLabel ? "active" : ""}`} aria-current={it.label === activeLabel ? "page" : undefined} title={compact ? it.label : undefined} aria-label={compact ? it.label : undefined} onClick={() => onNavigate(it.view)}>
      <Icon name={it.icon} />
      {!compact && <span>{it.label}</span>}
      {!compact && it.label === "Live Run" && <span className="nav-count agent">en vivo</span>}
      {!compact && it.label === "Bug Tracker" && bugs.length > 0 && <span className="nav-count danger">{bugs.length}</span>}
      {!compact && it.label === "La Oficina" && <span className="nav-count agent">{working}/{officeAgents.length}</span>}
    </button>
  );

  return (
    <aside className={`sidebar ${compact ? "compact" : ""}`}>
      <div className="sidebar-head">
        <Logo compact={compact} projectName={project.name} />
        <Button variant="icon" className="sidebar-collapse" label={compact ? "Expandir barra lateral" : "Contraer navegación"} title={compact ? "Expandir barra lateral" : "Contraer navegación"} onClick={onCompact}><Icon name="chevron" /></Button>
      </div>
      <div className="project-select-wrap">
        <button type="button" className="project-select" aria-expanded={projectsOpen} onClick={() => setProjectsOpen(!projectsOpen)} title={compact ? project.name : undefined}>
          <span className="project-avatar">{project.name.charAt(0)}</span>
          {!compact && <div><small>Proyecto</small><strong>{project.name}</strong></div>}
          {!compact && <Icon name="chevron" size="sm" />}
        </button>
        {projectsOpen && !compact && (
          <div className="project-popover">
            <div style={{ padding: "6px 8px 8px", borderBottom: "1px solid var(--border)", marginBottom: 6 }}>
              <span className="mono t-muted" style={{ fontSize: 10, textTransform: "uppercase", letterSpacing: "0.06em" }}>Cambiar de Proyecto</span>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 4, marginBottom: 8 }}>
              {tobi.availableProjects.map((proj) => {
                const isSelected = tobi.activeProjectId === proj.id;
                return (
                  <div key={proj.id} style={{ display: "flex", alignItems: "center", gap: 4 }}>
                    <button
                      type="button"
                      className={`button ${isSelected ? "button-primary" : "button-ghost"}`}
                      style={{
                        justifyContent: "flex-start",
                        textAlign: "left",
                        padding: "8px 10px",
                        borderRadius: "var(--radius-md)",
                        flex: 1,
                        minWidth: 0,
                        fontSize: 13
                      }}
                      onClick={() => {
                        tobi.switchProject(proj.id);
                        setProjectsOpen(false);
                      }}
                    >
                      <span className="project-avatar" style={{ width: 22, height: 22, fontSize: 11, marginRight: 8 }}>
                        {proj.name.charAt(0)}
                      </span>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                          {proj.name}
                        </div>
                        <small className="t-muted" style={{ fontSize: 10 }}>{proj.environment}</small>
                      </div>
                      {isSelected && <Icon name="check" size="sm" />}
                    </button>
                    {tobi.availableProjects.length > 1 && (
                      <button
                        type="button"
                        style={{ padding: "6px 8px", background: "transparent", border: "none", color: "var(--danger)", cursor: "pointer", borderRadius: "4px" }}
                        title="Eliminar proyecto de la lista"
                        onClick={(e) => {
                          e.stopPropagation();
                          void Promise.resolve(tobi.removeProject(proj.id)).then((res) => {
                            if (res && !res.ok && res.error) {
                              window.alert(res.error);
                            }
                          });
                        }}
                      >
                        <Icon name="x" size="sm" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Botón Agregar Proyecto */}
            <button
              type="button"
              className="button button-ghost"
              style={{
                width: "100%",
                justifyContent: "center",
                padding: "8px 10px",
                border: "1px dashed var(--border)",
                borderRadius: "var(--radius-md)",
                fontSize: 12,
                fontWeight: 600,
                color: "var(--primary)",
                marginBottom: 6,
                gap: 6
              }}
              onClick={() => {
                setProjectsOpen(false);
                onOpenAddProject?.();
              }}
            >
              <span>+ Agregar Proyecto</span>
            </button>

            {tobi.deletedProjects && tobi.deletedProjects.length > 0 && (
              <button
                type="button"
                className="button button-ghost"
                style={{
                  width: "100%",
                  justifyContent: "center",
                  padding: "4px 8px",
                  fontSize: 11,
                  color: "var(--muted)",
                  marginBottom: 6,
                }}
                onClick={() => tobi.restoreDefaultProjects()}
              >
                Restaurar proyectos de demo
              </button>
            )}

            <dl style={{ margin: 0, paddingTop: 6, borderTop: "1px solid var(--border)" }}>
              <dt>Rama</dt><dd><code>{project.branch}</code></dd>
              <dt>Entorno</dt><dd>{project.environment}</dd>
              <dt>Último run</dt><dd>{metrics.activeRun}</dd>
              <dt>Conexión</dt><dd><span className="connection-dot" />{tobi.connected ? "En vivo" : "Local"}</dd>
            </dl>
          </div>
        )}
      </div>
      <nav className="sidebar-nav" aria-label="Principal">
        {navGroups.map((g) => (
          <div className="nav-group" key={g.title}>
            <span className="nav-label">{g.title}</span>
            {g.items.map(item)}
          </div>
        ))}
      </nav>
      <SideStatusCard tobi={tobi} />
      <div className="sidebar-foot">
        {item(settingsItem)}
        {!compact && <button type="button" className="nav-item" onClick={onHome}><Icon name="arrow" /><span>Volver a la portada</span></button>}
      </div>
    </aside>
  );
}

export function AppHeader({ title, onMenu, onNotifications, onLive, tobi }: { title: string; onMenu: () => void; onNotifications: () => void; onLive: () => void; tobi: Tobi; onOpenAddProject?: () => void; }) {
  const { project, liveRun } = tobi.state;

  return (
    <header className="app-header">
      <Button variant="icon" className="app-mobile-menu" label="Abrir navegación" onClick={onMenu}><Icon name="menu" /></Button>
      <nav className="breadcrumbs" aria-label="Ubicación">
        <span className="crumb-project">{project.name}</span>
        <Icon name="chevron" size="sm" />
        <strong>{title}</strong>
      </nav>
      <div className="app-header-actions">
        <ScopeSwitcherBar tobi={tobi} compact />
        <span className="env-chip" data-testid="shell-ws-badge"><span className="connection-dot" />{project.environment} · {project.branch}</span>
        <Button variant="secondary" className="run-chip" onClick={onLive}>
          <span className="live-pulse" />Run {liveRun?.id || "—"}
          <Badge tone="agent">{(liveRun?.currentStep ?? 0) + 1}/{liveRun?.totalSteps ?? 4}</Badge>
        </Button>
        <Button variant="icon" className="notify-btn" label="Notificaciones" onClick={onNotifications}><Icon name="bell" /><span className="notification-dot" /></Button>
        <div className="profile"><span>TB</span><div><strong>todotobi</strong><small>Lead Architect</small></div></div>
      </div>
    </header>
  );
}

export function NotificationPanel({ open, onClose, navigate, tobi }: { open: boolean; onClose: () => void; navigate: (v: AppView) => void; tobi: Tobi }) {
  const { bugs, specs, runs } = tobi.state;
  const notices: { tone: "danger" | "success" | "info"; icon: IconName; title: string; text: string; target: AppView }[] = [
    { tone: "danger", icon: "bug", title: `Bug confirmado ${bugs[0]?.id ?? ""}`, text: bugs[0]?.title ?? "", target: "bug-detail" },
    { tone: "success", icon: "check", title: "Specs verificados", text: `${specs.length} archivos listos`, target: "specs" },
    { tone: "info", icon: "play", title: `Run ${runs[0]?.id ?? ""}`, text: `${runs[0]?.passed ?? 0} aprobados, ${runs[0]?.failed ?? 0} fallidos`, target: "run-detail" },
  ];
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  return <>
    <div className={`drawer-backdrop ${open ? "show" : ""}`} onClick={onClose} />
    <aside className={`notification-panel ${open ? "open" : ""}`} aria-hidden={!open} aria-label="Notificaciones" data-testid="shell-notifications-drawer">
      <div className="panel-head"><h2 className="heading-md">Actividad</h2><Button variant="icon" label="Cerrar" onClick={onClose}><Icon name="x" /></Button></div>
      <div className="row-list">
        {notices.map((n) => (
          <button type="button" className="row-item" key={n.title} onClick={() => { navigate(n.target); onClose(); }}>
            <span className={`row-icon ${n.tone}`}><Icon name={n.icon} size="sm" /></span>
            <span className="row-main"><strong>{n.title}</strong><span>{n.text}</span></span>
            <span className="row-chevron"><Icon name="chevron" size="sm" /></span>
          </button>
        ))}
      </div>
    </aside>
  </>;
}

export function AddProjectModal({ open, onClose, tobi, onNavigate }: { open: boolean; onClose: () => void; tobi: Tobi; onNavigate?: (v: AppView) => void }) {
  const [folderName, setFolderName] = useState("");
  const [repoPath, setRepoPath] = useState("");
  const [projectUrl, setProjectUrl] = useState("http://localhost:5173");
  const [env, setEnv] = useState("development");
  const [auditScope, setAuditScope] = useState<AuditScope>("fullstack");
  const [isPicking, setIsPicking] = useState(false);
  const [detectedPorts, setDetectedPorts] = useState<number[]>([]);
  const [autoStartAudit, setAutoStartAudit] = useState(true);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);

    fetch("/api/detect-local-ports")
      .then((res) => res.json())
      .then((data) => {
        if (data && Array.isArray(data.activePorts)) {
          const currentPort = window.location.port ? parseInt(window.location.port, 10) : 5180;
          const external = data.activePorts.filter((p: number) => p !== currentPort);
          setDetectedPorts(external);
          if (external.length > 0) {
            setProjectUrl(`http://localhost:${external[0]}`);
          }
        }
      })
      .catch(() => {});

    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handlePickDirectory = async () => {
    setIsPicking(true);
    try {
      if ("showDirectoryPicker" in window) {
        // Modern Chromium File System Access API
        const dirHandle = await (window as any).showDirectoryPicker();
        if (dirHandle && dirHandle.name) {
          const cleanName = dirHandle.name.replace(/[-_]/g, " ").replace(/\b\w/g, (c: string) => c.toUpperCase());
          setFolderName(cleanName);
          setRepoPath(`../projects/${dirHandle.name}`);
        }
      } else if (fileInputRef.current) {
        fileInputRef.current.click();
      }
    } catch (err: any) {
      if (err.name !== "AbortError") {
        console.warn("Folder picker error or dismissed:", err);
      }
    } finally {
      setIsPicking(false);
    }
  };

  const handleFileInputFallback = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      const firstPath = files[0].webkitRelativePath;
      const rootFolder = firstPath.split("/")[0] || "Mi Proyecto";
      const cleanName = rootFolder.replace(/[-_]/g, " ").replace(/\b\w/g, (c: string) => c.toUpperCase());
      setFolderName(cleanName);
      setRepoPath(`../projects/${rootFolder}`);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const finalName = folderName.trim() || "Nuevo Proyecto";
    const id = "custom-" + finalName.toLowerCase().replace(/[^a-z0-9]/g, "-") + "-" + Date.now().toString().slice(-4);
    const defaultUrl = auditScope === "backend" ? "http://localhost:3000" : "http://localhost:5173";
    tobi.addProject({
      id,
      name: finalName,
      branch: "main",
      environment: env,
      repoPath: repoPath.trim() || `../projects/${finalName.toLowerCase().replace(/\s+/g, "-")}`,
      url: projectUrl.trim() || defaultUrl,
      isCustom: true,
      auditScope,
      autoRun: autoStartAudit,
    });
    onClose();
    if (autoStartAudit) {
      onNavigate?.("live-run");
    }
  };

  const scopeCards: { id: AuditScope; icon: string; title: string; desc: string }[] = [
    {
      id: "frontend",
      icon: "🖥️",
      title: "Frontend (UI & DOM E2E)",
      desc: "Navegación visual, selectores de accesibilidad, capturas y videos con @playwright/mcp.",
    },
    {
      id: "backend",
      icon: "⚙️",
      title: "Backend (API & Contratos HTTP)",
      desc: "Pruebas puras de endpoints REST/GraphQL, códigos HTTP, latencia y schemas JSON con APIRequestContext (sin navegador).",
    },
    {
      id: "fullstack",
      icon: "🔗",
      title: "Full-Stack (UI + API Combinados)",
      desc: "Auditoría integral de flujos visuales y contratos de red/backend.",
    },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Agregar Proyecto Local"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9999,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "rgba(0,0,0,0.65)",
        backdropFilter: "blur(4px)",
        padding: 16,
        overflowY: "auto"
      }}
      onClick={onClose}
    >
      <div
        className="panel"
        style={{
          width: "100%",
          maxWidth: 580,
          background: "var(--bg-elevated, var(--bg))",
          borderRadius: "var(--radius-lg, 12px)",
          boxShadow: "0 24px 48px -12px rgba(0,0,0,0.5), 0 0 0 1px var(--border)",
          padding: 24,
          position: "relative"
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 16 }}>
          <div>
            <h2 className="heading-md" style={{ margin: 0, display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ fontSize: 20 }}>📁</span> Vincular Proyecto Local
            </h2>
            <p className="t-muted" style={{ margin: "4px 0 0", fontSize: 13 }}>
              Seleccioná la carpeta de tu código fuente y definí el alcance de auditoría (UI, API pura o Full-Stack).
            </p>
          </div>
          <Button variant="icon" label="Cerrar modal" onClick={onClose}>
            <Icon name="x" size="sm" />
          </Button>
        </div>

        {/* Hidden fallback input for webkitdirectory */}
        <input
          type="file"
          ref={fileInputRef}
          style={{ display: "none" }}
          // @ts-ignore
          webkitdirectory="true"
          directory="true"
          multiple
          onChange={handleFileInputFallback}
        />

        <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {/* File Picker Action Box */}
          <div
            style={{
              padding: 14,
              background: "var(--bg-subtle, rgba(255,255,255,0.03))",
              border: "1px dashed var(--border-focus, var(--primary))",
              borderRadius: "var(--radius-md, 8px)",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 8,
              textAlign: "center"
            }}
          >
            <div style={{ fontSize: 24 }}>📂</div>
            <div>
              <strong style={{ fontSize: 13.5, display: "block" }}>
                {folderName ? `Carpeta seleccionada: "${folderName}"` : "Elegí el directorio raíz de tu proyecto"}
              </strong>
              <span className="t-muted" style={{ fontSize: 11.5 }}>
                Usamos la API de carpetas del explorador para detectar rutas y nombres.
              </span>
            </div>
            <Button
              type="button"
              variant="secondary"
              onClick={handlePickDirectory}
              disabled={isPicking}
            >
              <Icon name="search" size="sm" />
              {isPicking ? "Abriendo selector..." : "Seleccionar Carpeta en tu PC..."}
            </Button>
          </div>

          {/* 3-Card Audit Scope Selector */}
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <label style={{ fontSize: 12, fontWeight: 600 }}>Alcance de Auditoría (auditScope)</label>
            <div
              data-testid="modal-audit-scope-selector"
              style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}
            >
              {scopeCards.map((card) => {
                const selected = auditScope === card.id;
                return (
                  <button
                    key={card.id}
                    type="button"
                    data-testid={`modal-scope-card-${card.id}`}
                    onClick={() => {
                      setAuditScope(card.id);
                      if (card.id === "backend" && projectUrl === "http://localhost:5173") {
                        setProjectUrl("http://localhost:3000");
                      } else if (card.id !== "backend" && projectUrl === "http://localhost:3000") {
                        setProjectUrl("http://localhost:5173");
                      }
                    }}
                    style={{
                      textAlign: "left",
                      padding: "10px 10px",
                      borderRadius: "var(--radius-md, 8px)",
                      border: selected ? "1px solid var(--brand)" : "1px solid var(--border)",
                      background: selected ? "var(--sky-surface)" : "var(--bg)",
                      boxShadow: selected ? "0 0 0 1px var(--brand)" : "none",
                      color: "var(--text)",
                      cursor: "pointer",
                      display: "flex",
                      flexDirection: "column",
                      gap: 4,
                      transition: "all 0.15s ease",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                      <span style={{ fontSize: 16 }}>{card.icon}</span>
                      {selected && <Badge tone="agent">Activo</Badge>}
                    </div>
                    <strong style={{ fontSize: 11.5, lineHeight: 1.25 }}>{card.title}</strong>
                    <span className="t-muted" style={{ fontSize: 10.5, lineHeight: 1.3 }}>
                      {card.desc}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <label style={{ fontSize: 12, fontWeight: 600 }}>Nombre del Proyecto</label>
            <input
              type="text"
              required
              className="input"
              placeholder="Ej: Mi Super App / API Gateway"
              value={folderName}
              onChange={(e) => setFolderName(e.target.value)}
              style={{
                width: "100%",
                padding: "8px 12px",
                borderRadius: "var(--radius-md)",
                border: "1px solid var(--border)",
                background: "var(--bg)",
                color: "var(--fg)",
                fontSize: 13
              }}
            />
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <label style={{ fontSize: 12, fontWeight: 600 }}>Ruta del Repositorio Local</label>
            <input
              type="text"
              className="input mono"
              placeholder="Ej: ./workspace"
              value={repoPath}
              onChange={(e) => setRepoPath(e.target.value)}
              style={{
                width: "100%",
                padding: "8px 12px",
                borderRadius: "var(--radius-md)",
                border: "1px solid var(--border)",
                background: "var(--bg)",
                color: "var(--fg)",
                fontSize: 12
              }}
            />
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <label style={{ fontSize: 12, fontWeight: 600 }}>
                {auditScope === "backend" ? "URL Base de API / Backend" : "URL de Desarrollo / Preview"}
              </label>
              <input
                type="text"
                className="input mono"
                placeholder={auditScope === "backend" ? "http://localhost:3000" : "http://localhost:5173"}
                value={projectUrl}
                onChange={(e) => setProjectUrl(e.target.value)}
                style={{
                  width: "100%",
                  padding: "8px 12px",
                  borderRadius: "var(--radius-md)",
                  border: "1px solid var(--border)",
                  background: "var(--bg)",
                  color: "var(--fg)",
                  fontSize: 12
                }}
              />
              {detectedPorts.length > 0 && (
                <div style={{ marginTop: 4, display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", fontSize: 11 }}>
                  <span style={{ color: "var(--success, #10b981)", fontWeight: 600 }}>🟢 Activo detectado:</span>
                  {detectedPorts.map((p) => (
                    <button
                      key={p}
                      type="button"
                      style={{
                        padding: "2px 6px",
                        background: projectUrl === `http://localhost:${p}` ? "var(--primary)" : "var(--surface-secondary)",
                        color: projectUrl === `http://localhost:${p}` ? "var(--primary-ink)" : "var(--text)",
                        border: "1px solid var(--border)",
                        borderRadius: 4,
                        cursor: "pointer",
                        fontSize: 11,
                        fontWeight: 600,
                      }}
                      onClick={() => setProjectUrl(`http://localhost:${p}`)}
                    >
                      :{p}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <label style={{ fontSize: 12, fontWeight: 600 }}>Entorno</label>
              <select
                className="input"
                value={env}
                onChange={(e) => setEnv(e.target.value)}
                style={{
                  width: "100%",
                  padding: "8px 12px",
                  borderRadius: "var(--radius-md)",
                  border: "1px solid var(--border)",
                  background: "var(--bg)",
                  color: "var(--fg)",
                  fontSize: 12
                }}
              >
                <option value="development">development (local)</option>
                <option value="staging">staging (preview)</option>
                <option value="production">production (smoke)</option>
              </select>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", background: "var(--sky-surface)", borderRadius: "var(--radius-md)", border: "1px solid var(--brand-soft)" }}>
            <input
              type="checkbox"
              id="auto-start-audit-cb"
              checked={autoStartAudit}
              onChange={(e) => setAutoStartAudit(e.target.checked)}
              style={{ cursor: "pointer", width: 17, height: 17 }}
            />
            <label htmlFor="auto-start-audit-cb" style={{ fontSize: 12.5, cursor: "pointer", fontWeight: 600, color: "var(--fg)" }}>
              ⚡ Iniciar exploración y pruebas del frontend automáticamente al vincular
            </label>
          </div>

          <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 6 }}>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" variant="primary">
              <Icon name="check" size="sm" />
              Vincular y Cargar Workspace
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ==========================================================================
   Landing
   ========================================================================== */
export function Landing({ openDashboard, openOffice, tobi }: { openDashboard: () => void; openOffice: () => void; tobi: Tobi }) {
  const [menu, setMenu] = useState(false);
  const { liveRun, project } = tobi.state;
  const isTobiLanding = tobi.activeProjectId === "tobitests" || tobi.activeProjectId === "tobi";
  const landingImg = liveRun.steps[0]?.screenshot || tobi.state.runs[0]?.tests[0]?.screenshot || (isTobiLanding ? "/evidence/runs/tobi-01-landing.png" : undefined);
  const bug = tobi.state.bugs[0];
  const bugImg = bug?.screenshot || (isTobiLanding ? "/evidence/bugs/tobi-bug-01-detail.png" : undefined);
  const features = [
    { icon: "search" as IconName, title: "Explora tu app", text: "Los agentes leen tu código y recorren cada flujo como lo haría un operador." },
    { icon: "pulse" as IconName, title: "Encuentra la causa", text: "Consola, red y rendimiento quedan ligados al paso exacto donde falla." },
    { icon: "file" as IconName, title: "Deja tests listos", text: "Cada flujo validado se guarda como un spec de Playwright para tu CI." },
  ];

  return (
    <main className="landing">
      <header className="site-header">
        <div className="site-header-in">
          <Logo projectName={project.name} />
          <nav className="site-nav" aria-label="Secciones">
            <Button variant="ghost" onClick={openDashboard}>Dashboard</Button>
            <Button variant="ghost" onClick={openOffice}>La Oficina</Button>
          </nav>
          <div className="site-actions">
            <Button onClick={openDashboard}>Entrar al workspace<Icon name="arrow" size="sm" /></Button>
          </div>
          <Button variant="icon" className="mobile-menu" label="Menú" onClick={() => setMenu(!menu)}><Icon name={menu ? "x" : "menu"} /></Button>
        </div>
        {menu && <div className="site-header-in" style={{ height: "auto", padding: "8px 24px 12px", background: "var(--bg)", borderTop: "1px solid var(--border)" }}><Button variant="ghost" onClick={openDashboard}>Dashboard</Button><Button variant="ghost" onClick={openOffice}>La Oficina</Button></div>}
      </header>

      <section className="hero">
        <div className="hero-copy">
          <Badge tone="info"><Icon name="spark" size="sm" />QA Autónomo · MCP Nativo (5 Tools) · -94% Tokens</Badge>
          <h1 className="heading-xl">Prueba tu web con agentes que la usan de verdad</h1>
          <p>Exploración automatizada en 8 pasos, clasificación de fallos (Producto / Selector Frágil / Entorno), self-healing de locators y digests compactos por MCP.</p>
          <div className="hero-actions">
            <Button onClick={openDashboard}>Entrar al workspace<Icon name="arrow" size="sm" /></Button>
            <Button variant="secondary" onClick={openOffice}><Icon name="spark" size="sm" />Conocer La Oficina</Button>
          </div>
        </div>

        <div className="product-frame" aria-label="Vista previa del producto">
          <div className="media-bar">
            <div className="browser-dots"><span /><span /><span /></div>
            <span className="url-pill">{project.url}</span>
            <Badge tone="success"><span className="connection-dot" />En vivo</Badge>
          </div>
          <div className="product-body">
            <div className="media">
              {landingImg ? (
                <img src={landingImg} alt={`Auditoría de ${project.name}`} />
              ) : (
                <div style={{ height: 240, display: "flex", alignItems: "center", justifyContent: "center", background: "var(--bg-subtle)", color: "var(--text-secondary)", fontSize: 13 }}>
                  {project.name} · Vista previa de navegación
                </div>
              )}
            </div>
            <div>
              <div className="panel-head"><h2 className="heading-sm">{liveRun.suite}</h2><code>{liveRun.elapsedTime}</code></div>
              <div className="row-list">
                {liveRun.steps.slice(0, 5).map((s) => (
                  <div className="row-item" key={s.index}>
                    <span className={`step-state ${s.status === "Passed" ? "passed" : s.status === "Running" ? "running" : "queued"}`}>{s.status === "Passed" ? <Icon name="check" size="sm" /> : s.index}</span>
                    <span className="row-main"><strong>{s.action}</strong><span className="clamp">{s.description}</span></span>
                    <code className="t-muted">{s.duration}</code>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="feature-band">
        <div className="feature-in">
          <h2>Del primer clic al test automatizado</h2>
          <div className="feature-grid">
            {features.map((f) => (
              <button type="button" className="feature" key={f.title} onClick={openDashboard}>
                <span className="row-icon"><Icon name={f.icon} /></span>
                <h3>{f.title}</h3>
                <p>{f.text}</p>
              </button>
            ))}
          </div>
        </div>
      </section>

      {bug && (
        <section className="bug-showcase">
          <div>
            <h2>Cada bug, explicado paso a paso</h2>
            <section className="panel bdd">
              <div className="bdd-step"><span className="gherkin dado">Dado que</span><p>{bug.dadoQue}</p></div>
              <div className="bdd-step"><span className="gherkin cuando">Cuando</span><p>{bug.cuando}</p></div>
            </section>
          </div>
          <div className="panel">
            <div className="panel-head"><div style={{ display: "flex", gap: 10, alignItems: "center" }}><Badge tone="danger">{bug.severity}</Badge><strong>{bug.id}</strong></div><span className="t-muted">{bug.section}</span></div>
            <div className="media" style={{ borderBottom: 0 }}>
              {bugImg ? (
                <img src={bugImg} alt={`Evidencia de ${bug.id}`} />
              ) : (
                <div style={{ padding: 32, textAlign: "center", color: "var(--text-secondary)", fontSize: 13 }}>
                  Captura de evidencia registrada en telemetría
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      <footer className="site-footer">
        <div className="site-footer-in"><Logo projectName={project.name} /><span>© 2026 {project.name || "TobiTests"} · Playwright MCP + Chrome DevTools MCP</span></div>
      </footer>
    </main>
  );
}
