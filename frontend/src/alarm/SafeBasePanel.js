import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  BellRing,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock3,
  Download,
  Flame,
  HeartPulse,
  Home,
  Lock,
  LogOut,
  MonitorCheck,
  Power,
  RadioTower,
  RefreshCw,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Siren,
  UserCheck,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { alarmEntities, siteProfile } from "./entities";
import * as alarmApi from "./homeAssistantService";
import "./SafeBasePanel.css";

const DISCLAIMER =
  "Private self-monitoring dashboard only. This system does not contact police, fire, EMS, 911, or emergency services.";

const statusLabels = {
  disarmed: "Disarmed",
  armed_stay: "Armed Home",
  armed_away: "Armed Away",
  entry_delay: "Entry Delay",
  exit_delay: "Exit Delay",
  alarm_triggered: "Triggered",
  fire_alert: "Fire Alert",
  medical_alert: "Medical Alert",
  panic_alert: "Panic Alert",
  emergency_alert: "Emergency Alert",
  unknown: "Unknown",
};

const typeMeta = {
  Fire: { icon: Flame, priority: "Critical" },
  Medical: { icon: HeartPulse, priority: "Critical" },
  Panic: { icon: Siren, priority: "Critical" },
  Intrusion: { icon: ShieldAlert, priority: "High" },
  Motion: { icon: Activity, priority: "Medium" },
  System: { icon: MonitorCheck, priority: "Low" },
};

const filters = ["All", "Fire", "Medical", "Panic", "Intrusion", "Motion", "System", "Resolved", "Active"];
const workflowStatuses = ["New", "Acknowledged", "Verifying", "Resolved", "Closed"];
const notePresets = ["Acknowledged", "Verified as test", "False alarm", "Owner notified", "Resolved"];

function nowIso() {
  return new Date().toISOString();
}

function formatTime(value, fallback = "Never") {
  if (!value) return fallback;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return fallback;
  return date.toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function normalizeStatus(value) {
  return statusLabels[value] ? value : "unknown";
}

function inferType(item = {}) {
  const haystack = `${item.type || ""} ${item.category || ""} ${item.title || ""} ${item.device_name || ""}`.toLowerCase();
  if (haystack.includes("fire") || haystack.includes("smoke")) return "Fire";
  if (haystack.includes("medical")) return "Medical";
  if (haystack.includes("panic") || haystack.includes("sos")) return "Panic";
  if (haystack.includes("motion")) return "Motion";
  if (haystack.includes("door") || haystack.includes("window") || haystack.includes("intrusion") || haystack.includes("alarm")) return "Intrusion";
  return "System";
}

function eventToIncident(event) {
  const type = inferType(event);
  return {
    id: event.id || `event-${event.created_at}`,
    sourceId: event.id,
    type,
    priority: event.metadata?.priority || typeMeta[type]?.priority || "Low",
    site: event.metadata?.site || siteProfile.name,
    sensor: event.device_name || event.metadata?.sensor || "Home Assistant",
    createdAt: event.created_at || nowIso(),
    acknowledgedAt: event.metadata?.acknowledgedAt || null,
    resolvedAt: event.metadata?.resolvedAt || null,
    status: event.status === "resolved" ? "Resolved" : event.metadata?.workflowStatus || "New",
    notes: event.metadata?.notes || [],
    title: event.title || `${type} incident`,
  };
}

function buildFallbackState() {
  const createdAt = new Date(Date.now() - 1000 * 60 * 7).toISOString();
  return {
    user: { name: "Monitoring Operator", role: "owner" },
    panel: {
      status: "disarmed",
      panel_name: "TRB Home Monitoring",
      location_name: siteProfile.name,
      updated_at: nowIso(),
    },
    settings: {
      panel_name: "TRB Home Monitoring",
      location_name: siteProfile.name,
      demo_mode: false,
      read_only: false,
      home_assistant_token_configured: false,
    },
    devices: alarmEntities.sensors.map((sensor, index) => ({
      id: sensor.id,
      entity_id: sensor.id,
      name: sensor.name,
      type: sensor.type,
      room: sensor.zone,
      status: index === 3 ? "Clear" : "Closed",
      online: true,
      battery: `${96 - index * 3}%`,
      updated_at: new Date(Date.now() - index * 1000 * 60 * 4).toISOString(),
    })),
    events: [
      {
        id: "local-event-1",
        type: "system",
        title: "Home Assistant connection pending",
        message: "Backend-only integration is ready for configured Home Assistant credentials.",
        category: "System",
        severity: "info",
        status: "resolved",
        source: "Internal App",
        user_name: "System",
        created_at: createdAt,
      },
    ],
    private_monitoring_notice: DISCLAIMER,
  };
}

function Button({ children, className = "", tone = "secondary", ...props }) {
  return (
    <button className={`sentinel-btn ${tone} ${className}`} {...props}>
      {children}
    </button>
  );
}

function StatusPill({ children, tone = "neutral" }) {
  return <span className={`sentinel-pill ${tone}`}>{children}</span>;
}

function LoginScreen({
  onLogin,
  onLinkTrb,
  onRequestSetup,
  onCompleteSetup,
  loading,
  linking,
  setupLoading,
  error,
  setupError,
  setupMessage,
  trbUser,
}) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showSetup, setShowSetup] = useState(false);
  const [setupEmail, setSetupEmail] = useState("");
  const [setupToken, setSetupToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const submit = (event) => {
    event.preventDefault();
    onLogin(username.trim(), password);
  };

  const requestSetup = (event) => {
    event.preventDefault();
    onRequestSetup(setupEmail.trim());
  };

  const completeSetup = (event) => {
    event.preventDefault();
    onCompleteSetup(setupEmail.trim(), setupToken.trim(), newPassword, confirmPassword);
  };

  return (
    <main className="sentinel-login">
      <section className="sentinel-login-panel">
        <div className="sentinel-brand-mark">
          <ShieldCheck size={30} />
        </div>
        <p className="sentinel-kicker">Private Account Monitor</p>
        <h1>TRB Home Monitoring</h1>
        <p className="sentinel-copy">{DISCLAIMER}</p>
        <form onSubmit={submit} className="sentinel-form">
          <label>
            Email
            <input value={username} onChange={(event) => setUsername(event.target.value)} type="email" autoComplete="username" required />
          </label>
          <label>
            Password
            <input value={password} onChange={(event) => setPassword(event.target.value)} type="password" autoComplete="current-password" required />
          </label>
          {error ? <div className="sentinel-error">{error}</div> : null}
          <Button tone="primary" disabled={loading}>
            {loading ? <RefreshCw size={16} className="sentinel-spin" /> : <Lock size={16} />}
            Sign in
          </Button>
          {trbUser ? (
            <Button type="button" onClick={onLinkTrb} disabled={loading || linking}>
              {linking ? <RefreshCw size={16} className="sentinel-spin" /> : <UserCheck size={16} />}
              Continue as {trbUser.name || trbUser.email}
            </Button>
          ) : null}
        </form>
        <p className="sentinel-hint">Signed-in TRB users can link this monitor to their main account.</p>
        <Button type="button" onClick={() => setShowSetup((current) => !current)} disabled={loading || setupLoading}>
          {showSetup ? "Hide first-time setup" : "First-time super admin setup"}
        </Button>
        {showSetup ? (
          <form onSubmit={completeSetup} className="sentinel-form">
            <p className="sentinel-hint">Request a short-lived, one-time token. It is sent only to the configured super-admin email.</p>
            <label>
              Super-admin email
              <input value={setupEmail} onChange={(event) => setSetupEmail(event.target.value)} type="email" autoComplete="email" required />
            </label>
            <Button type="button" onClick={requestSetup} disabled={setupLoading || !setupEmail.trim()}>
              {setupLoading ? <RefreshCw size={16} className="sentinel-spin" /> : <Lock size={16} />}
              Email one-time token
            </Button>
            <label>
              One-time setup token
              <input value={setupToken} onChange={(event) => setSetupToken(event.target.value)} autoComplete="one-time-code" required />
            </label>
            <label>
              New password
              <input value={newPassword} onChange={(event) => setNewPassword(event.target.value)} type="password" autoComplete="new-password" minLength={10} required />
            </label>
            <label>
              Confirm new password
              <input value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} type="password" autoComplete="new-password" minLength={10} required />
            </label>
            {setupMessage ? <p className="sentinel-hint">{setupMessage}</p> : null}
            {setupError ? <div className="sentinel-error">{setupError}</div> : null}
            <Button tone="primary" disabled={setupLoading}>
              {setupLoading ? <RefreshCw size={16} className="sentinel-spin" /> : <ShieldCheck size={16} />}
              Complete secure setup
            </Button>
          </form>
        ) : null}
      </section>
    </main>
  );
}

function TopBar({ panel, connection, incidents, sensors, lastEvent, alarmUser, onRefresh, onLogout }) {
  const normalized = normalizeStatus(panel?.status);
  const onlineSensors = sensors.filter((sensor) => sensor.online !== false).length;
  return (
    <header className="sentinel-topbar">
      <div>
        <p className="sentinel-kicker">TRB Home Monitoring</p>
        <h1>{statusLabels[normalized]}</h1>
      </div>
      <div className="sentinel-topbar-grid">
        <StatusPill tone={normalized.includes("alert") || normalized === "alarm_triggered" ? "danger" : normalized.includes("armed") ? "warning" : "success"}>
          <Shield size={14} /> {statusLabels[normalized]}
        </StatusPill>
        <StatusPill tone={connection === "online" ? "success" : connection === "reconnecting" ? "warning" : "danger"}>
          {connection === "online" ? <Wifi size={14} /> : <WifiOff size={14} />} HA {connection}
        </StatusPill>
        <StatusPill tone={incidents.length ? "danger" : "neutral"}>{incidents.length} active incidents</StatusPill>
        <StatusPill tone="neutral">{onlineSensors}/{sensors.length} sensors online</StatusPill>
        {alarmUser?.linked_trb_account ? (
          <StatusPill tone="success"><UserCheck size={14} /> TRB linked</StatusPill>
        ) : null}
        <StatusPill tone="neutral"><Clock3 size={14} /> {formatTime(lastEvent)}</StatusPill>
        <Button onClick={onRefresh} title="Refresh states"><RefreshCw size={16} /></Button>
        <Button onClick={onLogout} title="Sign out"><LogOut size={16} /></Button>
      </div>
    </header>
  );
}

function IncidentQueue({ incidents, onWorkflow, onNote }) {
  return (
    <section className="sentinel-panel sentinel-queue">
      <div className="sentinel-panel-head">
        <div>
          <p className="sentinel-kicker">Signal Queue</p>
          <h2>Active Incidents</h2>
        </div>
        <StatusPill tone={incidents.length ? "danger" : "success"}>{incidents.length || "No"} active</StatusPill>
      </div>
      <div className="sentinel-incident-list">
        {incidents.length ? incidents.map((incident) => {
          const Icon = typeMeta[incident.type]?.icon || BellRing;
          return (
            <article key={incident.id} className={`sentinel-incident ${incident.priority.toLowerCase()}`}>
              <div className="sentinel-incident-main">
                <Icon size={22} />
                <div>
                  <div className="sentinel-incident-title">
                    <strong>{incident.type}</strong>
                    <StatusPill tone={incident.priority === "Critical" ? "danger" : incident.priority === "High" ? "warning" : "neutral"}>{incident.priority}</StatusPill>
                    <StatusPill>{incident.status}</StatusPill>
                  </div>
                  <p>{incident.site} / {incident.sensor}</p>
                  <small>{formatTime(incident.createdAt)}</small>
                </div>
              </div>
              <div className="sentinel-action-row">
                {workflowStatuses.slice(1).map((status) => (
                  <Button key={status} onClick={() => onWorkflow(incident.id, status)} disabled={incident.status === status || incident.status === "Closed"}>
                    {status === "Acknowledged" ? <UserCheck size={15} /> : status === "Resolved" ? <CheckCircle2 size={15} /> : <ChevronRight size={15} />}
                    {status.replace("Mark ", "")}
                  </Button>
                ))}
              </div>
              <div className="sentinel-notes">
                {notePresets.map((note) => (
                  <button key={note} onClick={() => onNote(incident.id, note)}>{note}</button>
                ))}
              </div>
            </article>
          );
        }) : (
          <div className="sentinel-empty">
            <CheckCircle2 size={28} />
            <strong>No active incidents</strong>
            <span>Home Assistant alarms and account test signals will appear here.</span>
          </div>
        )}
      </div>
    </section>
  );
}

function SiteCard({ panel, settings, connection }) {
  return (
    <section className="sentinel-panel">
      <div className="sentinel-panel-head">
        <div>
          <p className="sentinel-kicker">Site Card</p>
          <h2>{settings?.location_name || siteProfile.name}</h2>
        </div>
        <Home size={22} />
      </div>
      <dl className="sentinel-details">
        <div><dt>Address</dt><dd>{siteProfile.address}</dd></div>
        <div><dt>Current mode</dt><dd>{statusLabels[normalizeStatus(panel?.status)]}</dd></div>
        <div><dt>Last check-in</dt><dd>{formatTime(panel?.updated_at)}</dd></div>
        <div><dt>Connection</dt><dd>{connection}</dd></div>
      </dl>
      <div className="sentinel-disclaimer"><AlertTriangle size={18} /> {DISCLAIMER}</div>
    </section>
  );
}

function SensorGrid({ sensors }) {
  return (
    <section className="sentinel-panel sentinel-span-2">
      <div className="sentinel-panel-head">
        <div>
          <p className="sentinel-kicker">Sensor Grid</p>
          <h2>Home Assistant Entities</h2>
        </div>
        <RadioTower size={22} />
      </div>
      <div className="sentinel-sensor-grid">
        {sensors.map((sensor) => {
          const type = inferType(sensor);
          const Icon = typeMeta[type]?.icon || Activity;
          const stateText = sensor.status || sensor.state || "Unknown";
          const normalized = stateText.toLowerCase();
          const tone = sensor.online === false ? "offline" : normalized.includes("open") || normalized.includes("detected") || normalized.includes("alarm") ? "alarm" : normalized.includes("low") || normalized.includes("warning") ? "warning" : "normal";
          return (
            <article key={sensor.id || sensor.entity_id || sensor.name} className={`sentinel-sensor ${tone}`}>
              <div className="sentinel-sensor-icon"><Icon size={20} /></div>
              <div>
                <strong>{sensor.name}</strong>
                <span>{sensor.entity_id || sensor.id}</span>
              </div>
              <StatusPill tone={tone === "alarm" ? "danger" : tone === "warning" ? "warning" : tone === "offline" ? "neutral" : "success"}>{stateText}</StatusPill>
              <small>{sensor.battery ? `Battery ${sensor.battery}` : "Battery not reported"} / {sensor.online === false ? "Offline" : "Online"}</small>
              <small>Last changed {formatTime(sensor.updated_at || sensor.last_changed)}</small>
            </article>
          );
        })}
      </div>
    </section>
  );
}

function AlarmControls({ readOnly, onToggleReadOnly, onAction, busy }) {
  return (
    <section className="sentinel-panel">
      <div className="sentinel-panel-head">
        <div>
          <p className="sentinel-kicker">Alarm Control Panel</p>
          <h2>Home Assistant Controls</h2>
        </div>
        <Power size={22} />
      </div>
      <div className="sentinel-control-grid">
        <Button onClick={() => onAction("armed_stay", "Arm Home")} disabled={readOnly || busy}><ShieldCheck size={16} /> Arm Home</Button>
        <Button onClick={() => onAction("armed_away", "Arm Away", true)} disabled={readOnly || busy} tone="warning"><ShieldAlert size={16} /> Arm Away</Button>
        <Button onClick={() => onAction("disarmed", "Disarm", true)} disabled={readOnly || busy} tone="danger"><Lock size={16} /> Disarm</Button>
        <Button onClick={() => onAction("disarmed", "Reset Alarm", true)} disabled={readOnly || busy}><RefreshCw size={16} /> Reset Alarm</Button>
      </div>
      <label className="sentinel-toggle">
        <input type="checkbox" checked={readOnly} onChange={(event) => onToggleReadOnly(event.target.checked)} />
        Hide controls and use read-only monitoring mode
      </label>
      <p className="sentinel-muted">Controls call this app backend only. The backend is the only layer that may call Home Assistant, and this UI never asks for or stores alarm PINs.</p>
    </section>
  );
}

function TestSignalButtons({ onTrigger, readOnly }) {
  return (
    <section className="sentinel-panel">
      <div className="sentinel-panel-head">
        <div>
          <p className="sentinel-kicker">Signal Tests</p>
          <h2>Private Test Incidents</h2>
        </div>
        <BellRing size={22} />
      </div>
      <div className="sentinel-control-grid">
        <Button tone="danger" disabled={readOnly} onClick={() => onTrigger("Fire")}><Flame size={16} /> Test Fire</Button>
        <Button tone="danger" disabled={readOnly} onClick={() => onTrigger("Medical")}><HeartPulse size={16} /> Test Medical</Button>
        <Button tone="danger" disabled={readOnly} onClick={() => onTrigger("Panic")}><Siren size={16} /> Test Panic</Button>
      </div>
      <p className="sentinel-muted">Test signals create private incidents only unless backend Home Assistant helpers are configured.</p>
    </section>
  );
}

function EventTimeline({ events, activeFilter, onFilter }) {
  const visible = events.filter((event) => {
    if (activeFilter === "All") return true;
    if (activeFilter === "Resolved") return event.status === "resolved" || event.status === "Resolved";
    if (activeFilter === "Active") return !["resolved", "Resolved", "Closed"].includes(event.status);
    return inferType(event) === activeFilter;
  });

  return (
    <section className="sentinel-panel sentinel-span-2">
      <div className="sentinel-panel-head">
        <div>
          <p className="sentinel-kicker">Event Timeline</p>
          <h2>Live Activity</h2>
        </div>
        <div className="sentinel-filter-row">
          {filters.map((filter) => (
            <button key={filter} className={filter === activeFilter ? "active" : ""} onClick={() => onFilter(filter)}>{filter}</button>
          ))}
        </div>
      </div>
      <div className="sentinel-timeline">
        {visible.map((event) => (
          <article key={event.id || `${event.title}-${event.created_at}`}>
            <div className="sentinel-timeline-dot" />
            <div>
              <strong>{event.title || event.type}</strong>
              <p>{event.message || event.device_name || "No additional message"}</p>
              <small>{formatTime(event.created_at)} / {inferType(event)} / {event.source || event.metadata?.source || "Internal App"} / {event.user_name || "System"} / {event.status || "resolved"}</small>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

function IncidentsTable({ incidents }) {
  return (
    <section className="sentinel-panel sentinel-span-3">
      <div className="sentinel-panel-head">
        <div>
          <p className="sentinel-kicker">Incidents</p>
          <h2>Incident Register</h2>
        </div>
        <Search size={20} />
      </div>
      <div className="sentinel-table-wrap">
        <table className="sentinel-table">
          <thead>
            <tr>
              <th>ID</th>
              <th>Type</th>
              <th>Priority</th>
              <th>Site</th>
              <th>Sensor</th>
              <th>Created</th>
              <th>Acknowledged</th>
              <th>Resolved</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {incidents.map((incident) => (
              <tr key={incident.id}>
                <td>{String(incident.id).slice(-8)}</td>
                <td>{incident.type}</td>
                <td>{incident.priority}</td>
                <td>{incident.site}</td>
                <td>{incident.sensor}</td>
                <td>{formatTime(incident.createdAt)}</td>
                <td>{formatTime(incident.acknowledgedAt, "-")}</td>
                <td>{formatTime(incident.resolvedAt, "-")}</td>
                <td>{incident.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function ConfirmModal({ action, onConfirm, onCancel }) {
  if (!action) return null;
  return (
    <div className="sentinel-modal-backdrop" role="presentation">
      <div className="sentinel-modal" role="dialog" aria-modal="true" aria-labelledby="sentinel-confirm-title">
        <button className="sentinel-modal-close" onClick={onCancel} aria-label="Close"><X size={18} /></button>
        <AlertTriangle size={28} />
        <h2 id="sentinel-confirm-title">Confirm {action.label}</h2>
        <p>This controls Home Assistant through the app backend only. It does not contact emergency services and does not require a real alarm PIN.</p>
        <div className="sentinel-action-row">
          <Button onClick={onCancel}>Cancel</Button>
          <Button tone={action.tone || "primary"} onClick={onConfirm}><Check size={16} /> Confirm</Button>
        </div>
      </div>
    </div>
  );
}

export default function SafeBasePanel() {
  const location = useLocation();
  const { user: trbUser, loading: trbAuthLoading } = useAuth();
  const [state, setState] = useState(null);
  const [loading, setLoading] = useState(true);
  const [linking, setLinking] = useState(false);
  const [loginError, setLoginError] = useState("");
  const [setupLoading, setSetupLoading] = useState(false);
  const [setupError, setSetupError] = useState("");
  const [setupMessage, setSetupMessage] = useState("");
  const [connection, setConnection] = useState("reconnecting");
  const [readOnly, setReadOnly] = useState(false);
  const [filter, setFilter] = useState("All");
  const [localIncidents, setLocalIncidents] = useState([]);
  const [localEvents, setLocalEvents] = useState([]);
  const [confirmAction, setConfirmAction] = useState(null);
  const [busy, setBusy] = useState(false);
  const route = location.pathname.replace(/\/+$/, "");

  const applyState = useCallback((payload, nextConnection = "online") => {
    setState(payload);
    setReadOnly(Boolean(payload?.settings?.read_only));
    setConnection(nextConnection);
  }, []);

  const loadState = useCallback(async () => {
    try {
      const payload = await alarmApi.getSessionState();
      applyState(payload, "online");
    } catch (error) {
      setState(null);
      setConnection("offline");
    } finally {
      setLoading(false);
    }
  }, [applyState]);

  useEffect(() => {
    loadState();
  }, [loadState]);

  const hasAlarmSession = Boolean(state);

  useEffect(() => {
    if (!hasAlarmSession) return undefined;
    const interval = window.setInterval(async () => {
      try {
        const payload = await alarmApi.refreshState();
        applyState(payload, "online");
      } catch (error) {
        if (alarmApi.isAlarmAuthError(error)) {
          setState(null);
          setConnection("offline");
          return;
        }
        setConnection((current) => (current === "offline" ? "offline" : "reconnecting"));
      }
    }, 15000);
    return () => window.clearInterval(interval);
  }, [applyState, hasAlarmSession]);

  const login = async (username, password) => {
    setLoginError("");
    setLoading(true);
    try {
      const payload = await alarmApi.loginWithPassword(username, password);
      applyState(payload, "online");
    } catch (error) {
      setLoginError(alarmApi.formatAlarmApiError(error, "Could not sign in to the private monitor."));
    } finally {
      setLoading(false);
    }
  };

  const requestPasswordSetup = async (email) => {
    setSetupError("");
    setSetupMessage("");
    setSetupLoading(true);
    try {
      const payload = await alarmApi.requestPasswordSetupToken(email);
      setSetupMessage(payload?.message || "If first-time setup is available, a one-time token has been sent.");
    } catch (error) {
      setSetupError(alarmApi.formatAlarmApiError(error, "Could not request a setup token."));
    } finally {
      setSetupLoading(false);
    }
  };

  const completePasswordSetup = async (email, setupToken, newPassword, confirmPassword) => {
    setSetupError("");
    setSetupMessage("");
    if (newPassword !== confirmPassword) {
      setSetupError("Passwords do not match.");
      return;
    }
    setSetupLoading(true);
    try {
      const payload = await alarmApi.completePasswordSetup(email, setupToken, newPassword);
      applyState(payload, "online");
    } catch (error) {
      setSetupError(alarmApi.formatAlarmApiError(error, "Could not complete secure setup."));
    } finally {
      setSetupLoading(false);
    }
  };

  const linkTrbAccount = useCallback(async () => {
    if (!trbUser) return;
    setLoginError("");
    setLinking(true);
    try {
      const payload = await alarmApi.linkTrbAccount();
      applyState(payload, "online");
    } catch (error) {
      setLoginError(alarmApi.formatAlarmApiError(error, "Could not link this monitor to your TRB account."));
    } finally {
      setLinking(false);
      setLoading(false);
    }
  }, [applyState, trbUser]);

  useEffect(() => {
    if (state || loading || trbAuthLoading || !trbUser || linking) return;
    linkTrbAccount();
  }, [linkTrbAccount, linking, loading, state, trbAuthLoading, trbUser]);

  const sensors = useMemo(() => {
    const incoming = state?.devices?.length ? state.devices : buildFallbackState().devices;
    return incoming.map((device) => {
      const match = alarmEntities.sensors.find((sensor) => device.entity_id === sensor.id || device.id === sensor.id || device.name?.toLowerCase().includes(sensor.name.toLowerCase().split(" ")[0]));
      return {
        ...device,
        entity_id: device.entity_id || match?.id || device.id,
        type: device.type || match?.type || "System",
      };
    }).slice(0, 12);
  }, [state?.devices]);

  const events = useMemo(() => {
    const apiEvents = Array.isArray(state?.events) ? state.events : [];
    return [...localEvents, ...apiEvents].sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
  }, [localEvents, state?.events]);

  const incidents = useMemo(() => {
    const apiIncidents = events
      .filter((event) => event.severity === "critical" || ["active", "new"].includes(String(event.status || "").toLowerCase()))
      .map(eventToIncident);
    return [...localIncidents, ...apiIncidents]
      .filter((incident) => !["Closed"].includes(incident.status))
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }, [events, localIncidents]);

  const activeIncidents = incidents.filter((incident) => !["Resolved", "Closed"].includes(incident.status));
  const lastEvent = events[0]?.created_at || state?.panel?.updated_at;

  const createLocalEvent = useCallback((event) => {
    const nextEvent = {
      id: `local-${Date.now()}`,
      created_at: nowIso(),
      source: "Internal App",
      user_name: state?.user?.name || "Operator",
      ...event,
    };
    setLocalEvents((current) => [nextEvent, ...current].slice(0, 200));
    alarmApi.createEvent({
      type: nextEvent.type || "system",
      title: nextEvent.title,
      message: nextEvent.message,
      severity: nextEvent.severity || "info",
      status: nextEvent.status || "resolved",
      category: nextEvent.category || inferType(nextEvent).toLowerCase(),
      metadata: { source: "Internal App", ...(nextEvent.metadata || {}) },
    }).catch(() => {});
    return nextEvent;
  }, [state?.user?.name]);

  const runPanelAction = useCallback(async (status, label) => {
    setBusy(true);
    try {
      const event = {
        type: status === "disarmed" ? "disarmed" : "armed",
        title: label,
        message: `${label} requested from Sentinel portal.`,
        severity: "info",
        status: "resolved",
        category: "system",
      };
      const payload = await alarmApi.updatePanelState({ status, event });
      applyState(payload, connection === "offline" ? "reconnecting" : "online");
    } catch {
      setState((current) => ({
        ...(current || buildFallbackState()),
        panel: { ...((current || buildFallbackState()).panel), status, updated_at: nowIso() },
      }));
      createLocalEvent({ title: label, message: "Stored locally because backend was unavailable.", type: "system", severity: "info", status: "resolved" });
      setConnection("offline");
    } finally {
      setBusy(false);
      setConfirmAction(null);
    }
  }, [applyState, connection, createLocalEvent]);

  const requestPanelAction = (status, label, requiresConfirm = false) => {
    if (requiresConfirm) {
      setConfirmAction({ status, label, tone: status === "disarmed" ? "danger" : "warning" });
      return;
    }
    runPanelAction(status, label);
  };

  const triggerTestSignal = (type) => {
    const statusMap = { Fire: "fire_alert", Medical: "medical_alert", Panic: "panic_alert" };
    const incident = {
      id: `test-${type.toLowerCase()}-${Date.now()}`,
      type,
      priority: "Critical",
      site: siteProfile.name,
      sensor: `${type} Test Signal`,
      createdAt: nowIso(),
      acknowledgedAt: null,
      resolvedAt: null,
      status: "New",
      notes: [],
      title: `${type} test signal`,
    };
    setLocalIncidents((current) => [incident, ...current]);
    createLocalEvent({
      type: `${type.toLowerCase()}_alert`,
      title: `${type} test signal created`,
      message: "Private test incident created. No emergency services contacted.",
      severity: "critical",
      status: "active",
      category: type.toLowerCase(),
      metadata: { priority: "Critical", sensor: incident.sensor },
    });
    runPanelAction(statusMap[type], `${type} Test Signal`);
  };

  const updateIncident = (id, status) => {
    const timestamp = nowIso();
    setLocalIncidents((current) => current.map((incident) => (
      incident.id === id
        ? {
            ...incident,
            status,
            acknowledgedAt: status === "Acknowledged" && !incident.acknowledgedAt ? timestamp : incident.acknowledgedAt,
            resolvedAt: ["Resolved", "Closed"].includes(status) && !incident.resolvedAt ? timestamp : incident.resolvedAt,
          }
        : incident
    )));
    createLocalEvent({
      type: "operator_workflow",
      title: `Incident ${status}`,
      message: `Operator marked incident ${String(id).slice(-8)} as ${status}.`,
      severity: "info",
      status: status === "Closed" || status === "Resolved" ? "resolved" : "active",
      category: "system",
    });
  };

  const addNote = (id, note) => {
    setLocalIncidents((current) => current.map((incident) => (
      incident.id === id
        ? { ...incident, notes: [...(incident.notes || []), { note, at: nowIso(), user: state?.user?.name || "Operator" }] }
        : incident
    )));
    createLocalEvent({
      type: "operator_note",
      title: "Operator note added",
      message: note,
      severity: "info",
      status: "resolved",
      category: "system",
    });
  };

  const signOut = async () => {
    await alarmApi.logout().catch(() => {});
    setState(null);
    setLocalEvents([]);
    setLocalIncidents([]);
  };

  if (loading && !state) {
    return <div className="sentinel-shell sentinel-loading"><RefreshCw className="sentinel-spin" /> Loading Sentinel...</div>;
  }

  if (!state) {
    return (
      <LoginScreen
        onLogin={login}
        onLinkTrb={linkTrbAccount}
        onRequestSetup={requestPasswordSetup}
        onCompleteSetup={completePasswordSetup}
        loading={loading}
        linking={linking}
        setupLoading={setupLoading}
        error={loginError}
        setupError={setupError}
        setupMessage={setupMessage}
        trbUser={trbUser}
      />
    );
  }

  const isIncidentsPage = route.endsWith("/incidents");
  const isEventsPage = route.endsWith("/events");
  const isSensorsPage = route.endsWith("/sensors");

  return (
    <main className="sentinel-shell">
      <TopBar
        panel={state.panel}
        connection={connection}
        incidents={activeIncidents}
        sensors={sensors}
        lastEvent={lastEvent}
        alarmUser={state.user}
        onRefresh={async () => {
          try {
            applyState(await alarmApi.refreshState(), "online");
          } catch {
            setConnection("offline");
          }
        }}
        onLogout={signOut}
      />
      <nav className="sentinel-tabs">
        <Link to="/alarm" className={!isIncidentsPage && !isEventsPage && !isSensorsPage ? "active" : ""}>Dashboard</Link>
        <Link to="/alarm/incidents" className={isIncidentsPage ? "active" : ""}>Incidents</Link>
        <Link to="/alarm/sensors" className={isSensorsPage ? "active" : ""}>Sensors</Link>
        <Link to="/alarm/events" className={isEventsPage ? "active" : ""}>Events</Link>
        <a href={alarmApi.exportEventsUrl()}><Download size={15} /> Export CSV</a>
      </nav>
      <div className="sentinel-safety-banner"><AlertTriangle size={18} /> {DISCLAIMER}</div>
      <section className="sentinel-grid">
        {isIncidentsPage ? (
          <IncidentsTable incidents={incidents} />
        ) : isSensorsPage ? (
          <SensorGrid sensors={sensors} />
        ) : isEventsPage ? (
          <EventTimeline events={events} activeFilter={filter} onFilter={setFilter} />
        ) : (
          <>
            <IncidentQueue incidents={activeIncidents} onWorkflow={updateIncident} onNote={addNote} />
            <div className="sentinel-side-stack">
              <SiteCard panel={state.panel} settings={state.settings} connection={connection} />
              <AlarmControls readOnly={readOnly} onToggleReadOnly={setReadOnly} onAction={requestPanelAction} busy={busy} />
              <TestSignalButtons onTrigger={triggerTestSignal} readOnly={readOnly} />
            </div>
          </>
        )}
      </section>
      <ConfirmModal
        action={confirmAction}
        onCancel={() => setConfirmAction(null)}
        onConfirm={() => runPanelAction(confirmAction.status, confirmAction.label)}
      />
    </main>
  );
}
