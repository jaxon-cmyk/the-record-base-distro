import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import axios from "axios";
import {
  Activity,
  AlertTriangle,
  Bell,
  Building2,
  Camera,
  CheckCircle2,
  Download,
  Flame,
  HeartPulse,
  Home,
  Lock,
  LogOut,
  Mail,
  MonitorCog,
  PanelTop,
  Plus,
  Radio,
  Settings,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Stethoscope,
  Trash2,
  UserCog,
  Users,
  Volume2,
  Wifi,
  XCircle,
} from "lucide-react";
import { getBackendBaseUrl } from "../lib/backendUrl";
import * as homeAssistant from "./homeAssistantService";
import "./SafeBasePanel.css";

const API = `${getBackendBaseUrl()}/api/alarm`;
const DISCLAIMER = "Demo alert only. Real emergency dispatch requires licensed monitoring integration.";

const STATUS_LABELS = {
  disarmed: "DISARMED",
  armed_stay: "ARMED STAY",
  armed_away: "ARMED AWAY",
  entry_delay: "ENTRY DELAY",
  exit_delay: "EXIT DELAY",
  alarm_triggered: "ALARM TRIGGERED",
  fire_alert: "FIRE ALERT",
  panic_alert: "PANIC ALERT",
  medical_alert: "MEDICAL ALERT",
  emergency_alert: "EMERGENCY ALERT",
};

const CRITICAL_STATUSES = new Set(["alarm_triggered", "fire_alert", "panic_alert", "medical_alert", "emergency_alert"]);
const DELAY_STATUSES = new Set(["entry_delay", "exit_delay"]);
const ARMED_STATUSES = new Set(["armed_stay", "armed_away"]);

const navItems = [
  ["panel", "Panel", ShieldCheck],
  ["devices", "Devices", Radio],
  ["cameras", "Cameras", Camera],
  ["alerts", "Alerts", Bell],
  ["emergency", "Emergency", ShieldAlert],
  ["contacts", "Contacts", Users],
  ["health", "Health", Activity],
  ["commercial", "Commercial", Building2],
  ["settings", "Settings", Settings],
  ["admin", "Admin", UserCog],
];

const featureCards = [
  ["Alarm panel", "Arm, disarm, countdowns, sensor logic, and full-screen alert states."],
  ["Panic/fire/medical demo alerts", "Press-and-hold emergency buttons with local-only event records."],
  ["Local alarm sounds", "Browser-safe Web Audio tones for sirens, beeps, and warning chirps."],
  ["Device dashboard", "Demo sensors, locks, sirens, batteries, Wi-Fi, rooms, and status testing."],
  ["Camera placeholders", "Camera grid ready for future stream wiring without live feeds in v1."],
  ["Commercial mode", "Zones, bypass, walk test, system test, and event export."],
  ["Home Assistant-ready", "Placeholder service module for future REST integration."],
  ["Installer dashboard", "Admin area and settings structure for future installer workflows."],
];

const pricing = [
  ["Home", "$19/mo", "Tablet alarm panel demo for homes and families."],
  ["Pro", "$49/mo", "Contacts, alerts, cameras, health, and commercial-ready controls."],
  ["Installer", "$149/mo", "Multi-site and installer placeholders for future expansion."],
];

const eventFilters = ["all", "security", "fire", "medical", "panic", "emergency", "system", "device", "sound", "critical"];

function apiClient() {
  return axios.create({ baseURL: API, withCredentials: true, timeout: 15000 });
}

function formatDate(value) {
  if (!value) return "Never";
  try {
    return new Date(value).toLocaleString();
  } catch {
    return value;
  }
}

function statusClass(status) {
  if (CRITICAL_STATUSES.has(status)) return "critical";
  if (DELAY_STATUSES.has(status)) return "delay";
  if (ARMED_STATUSES.has(status)) return "armed";
  return "";
}

function eventCategory(event) {
  const type = String(event?.type || "");
  if (type.includes("fire")) return "fire";
  if (type.includes("medical")) return "medical";
  if (type.includes("panic")) return "panic";
  if (type.includes("emergency")) return "emergency";
  if (type.includes("device") || type.includes("sensor") || type.includes("motion") || type.includes("water")) return "device";
  if (type.includes("sound") || type.includes("muted")) return "sound";
  if (type.includes("alarm") || type.includes("pin") || type.includes("armed") || type.includes("disarmed")) return "security";
  return event?.category || "system";
}

function useAlarmAudio(settings, addLocalEvent) {
  const ctxRef = useRef(null);
  const loopRef = useRef(null);
  const mutedRef = useRef(false);

  const init = useCallback(() => {
    if (!ctxRef.current && typeof window !== "undefined") {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (AudioContext) ctxRef.current = new AudioContext();
    }
    if (ctxRef.current?.state === "suspended") ctxRef.current.resume();
    return ctxRef.current;
  }, []);

  const stopLoop = useCallback(() => {
    if (loopRef.current) {
      window.clearInterval(loopRef.current);
      loopRef.current = null;
    }
  }, []);

  const tone = useCallback((kind = "keypad", duration = 0.18) => {
    if (!settings?.sound_enabled || mutedRef.current) return;
    const ctx = init();
    if (!ctx) return;
    const gain = ctx.createGain();
    const osc = ctx.createOscillator();
    const now = ctx.currentTime;
    const volume = Math.max(0.02, Math.min(1, Number(settings?.alarm_volume || 75) / 100));
    const map = {
      keypad: [720, "sine", 0.08],
      warning: [180, "square", 0.18],
      countdown: [880, "triangle", 0.1],
      security: [620, "sawtooth", 0.34],
      fire: [960, "square", 0.38],
      panic: [440, "sawtooth", 0.38],
      medical: [520, "triangle", 0.36],
      emergency: [760, "square", 0.4],
    };
    const [freq, type, baseGain] = map[kind] || map.keypad;
    osc.frequency.setValueAtTime(freq, now);
    osc.type = type;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(baseGain * volume, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.03);
  }, [init, settings]);

  const playLoop = useCallback((kind) => {
    stopLoop();
    if (!settings?.sound_enabled || !settings?.siren_enabled) return;
    if (["panic", "medical", "emergency", "fire"].includes(kind) && !settings?.emergency_sounds) return;
    tone(kind, 0.55);
    loopRef.current = window.setInterval(() => tone(kind, 0.55), 900);
  }, [settings, stopLoop, tone]);

  const mute = useCallback(() => {
    mutedRef.current = true;
    stopLoop();
    addLocalEvent?.("sound_muted", "Alarm sound muted", "warning", "sound");
  }, [addLocalEvent, stopLoop]);

  const unmute = useCallback(() => {
    mutedRef.current = false;
  }, []);

  useEffect(() => stopLoop, [stopLoop]);

  return { init, tone, playLoop, stopLoop, mute, unmute };
}

function Landing({ onDemo, onLogin }) {
  return (
    <div className="alarm-shell alarm-landing">
      <header className="alarm-topbar">
        <div className="alarm-brand"><span className="alarm-logo"><Shield size={24} /></span><span>TRB Alarm / SafeBase Panel</span></div>
        <div className="alarm-actions">
          <button className="alarm-btn ghost" onClick={onLogin}><Lock size={18} /> Login</button>
          <button className="alarm-btn primary" onClick={onDemo}><PanelTop size={18} /> Open Demo Panel</button>
        </div>
      </header>
      <main className="alarm-hero">
        <section>
          <p className="alarm-kicker">Tablet alarm panel for smart homes and small security companies</p>
          <h1>SafeBase Panel</h1>
          <p>A fullscreen wall-tablet alarm control panel with demo sensors, emergency placeholders, local sounds, camera cards, contacts, commercial mode, and Home Assistant-ready structure.</p>
          <div className="alarm-demo-banner">{DISCLAIMER} No police, fire, medical, 911, or monitoring dispatch is contacted.</div>
          <div className="alarm-actions" style={{ marginTop: 18 }}>
            <button className="alarm-btn primary" onClick={onDemo}><PanelTop size={18} /> Open Demo Panel</button>
            <button className="alarm-btn ghost" onClick={onLogin}><Lock size={18} /> Alarm Login</button>
          </div>
          <div className="alarm-feature-grid" style={{ marginTop: 18 }}>
            {featureCards.map(([title, text]) => <div className="alarm-card" key={title}><h3>{title}</h3><p className="alarm-muted">{text}</p></div>)}
          </div>
        </section>
        <aside className="alarm-preview">
          <div className="alarm-preview-screen">
            <div className="alarm-status-orb"><div><span className="alarm-muted">System ready</span><strong>DISARMED</strong></div></div>
            <div className="alarm-control-grid">
              <button className="alarm-btn primary">Arm Stay</button>
              <button className="alarm-btn primary">Arm Away</button>
              <button className="alarm-btn safe">Disarm</button>
              <button className="alarm-btn danger">Emergency</button>
            </div>
            <div className="alarm-pricing-grid">
              {pricing.map(([name, price, text]) => <div className="alarm-card" key={name}><h3>{name}</h3><strong>{price}</strong><p className="alarm-muted">{text}</p></div>)}
            </div>
          </div>
        </aside>
      </main>
    </div>
  );
}

function Login({ onDemo, onAuthenticated }) {
  const [email, setEmail] = useState("alarm-demo@therecordbase.com");
  const [password, setPassword] = useState("SafeBaseDemo!2026");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { data } = await apiClient().post("/auth/login", { email, password });
      onAuthenticated(data);
    } catch (err) {
      setError(err?.response?.data?.detail || "Could not sign in to TRB Alarm.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="alarm-shell alarm-login">
      <form className="alarm-panel-card alarm-login-card" onSubmit={submit}>
        <div className="alarm-brand"><span className="alarm-logo"><Shield size={24} /></span><span>SafeBase Panel Login</span></div>
        <p className="alarm-muted">Separate TRB Alarm login. This does not use Record Base music distribution accounts.</p>
        <div className="alarm-field"><label>Email</label><input value={email} onChange={(e) => setEmail(e.target.value)} /></div>
        <div className="alarm-field"><label>Password</label><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} /></div>
        {error && <div className="alarm-demo-banner">{error}</div>}
        <div className="alarm-actions">
          <button className="alarm-btn primary" disabled={busy} type="submit"><Lock size={18} /> Login</button>
          <button className="alarm-btn ghost" type="button" disabled={busy} onClick={onDemo}><PanelTop size={18} /> Demo Login</button>
        </div>
      </form>
    </div>
  );
}

function PinModal({ title, kind = "user", length = 4, onCancel, onSuccess, audio }) {
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const targetLength = Number(length) === 6 ? 6 : 4;

  async function press(value) {
    audio?.tone("keypad", 0.08);
    const next = `${pin}${value}`.slice(0, targetLength);
    setPin(next);
    setError("");
    if (next.length === targetLength) {
      try {
        await apiClient().post("/pin/verify", { pin: next, kind });
        onSuccess(next);
      } catch (err) {
        audio?.tone("warning", 0.2);
        setError(err?.response?.data?.detail || "Wrong PIN");
        setPin("");
      }
    }
  }

  return (
    <div className="alarm-modal-backdrop">
      <div className="alarm-modal">
        <h2>{title}</h2>
        <p className="alarm-muted">Enter the {targetLength}-digit {kind === "admin" ? "admin" : "user"} PIN.</p>
        <div className="alarm-pin-dots">{Array.from({ length: targetLength }).map((_, i) => <span key={i} className={i < pin.length ? "filled" : ""} />)}</div>
        {error && <div className="alarm-demo-banner">{error}</div>}
        <div className="alarm-keypad">
          {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => <button type="button" className="alarm-btn" key={n} onClick={() => press(n)}>{n}</button>)}
          <button type="button" className="alarm-btn ghost" onClick={() => setPin("")}>Clear</button>
          <button type="button" className="alarm-btn" onClick={() => press(0)}>0</button>
          <button type="button" className="alarm-btn ghost" onClick={onCancel}>Cancel</button>
        </div>
      </div>
    </div>
  );
}

function HoldButton({ label, icon: Icon, tone, onConfirm, className = "danger" }) {
  const [progress, setProgress] = useState(0);
  const timerRef = useRef(null);
  const startRef = useRef(0);

  const stop = useCallback(() => {
    window.clearInterval(timerRef.current);
    timerRef.current = null;
    setProgress(0);
  }, []);

  const start = useCallback(() => {
    startRef.current = Date.now();
    timerRef.current = window.setInterval(() => {
      const next = Math.min(100, ((Date.now() - startRef.current) / 3000) * 100);
      setProgress(next);
      if (next >= 100) {
        stop();
        if (window.confirm(`Trigger ${label}? ${DISCLAIMER}`)) onConfirm(tone);
      }
    }, 80);
  }, [label, onConfirm, stop, tone]);

  return (
    <button
      type="button"
      className={`alarm-btn alarm-hold ${className}`}
      style={{ "--hold-progress": `${progress}%` }}
      onMouseDown={start}
      onMouseUp={stop}
      onMouseLeave={stop}
      onTouchStart={start}
      onTouchEnd={stop}
    >
      <Icon size={22} /> Hold 3s: {label}<span className="alarm-hold-bar" />
    </button>
  );
}

function SetupWizard({ state, onSave, audio }) {
  const [step, setStep] = useState(0);
  const [form, setForm] = useState({
    panel_name: state?.panel?.panel_name || "SafeBase Panel",
    location_name: state?.panel?.location_name || "Demo Home",
    pin_length: 4,
    user_pin: "1234",
    admin_pin: "9999",
    rooms: "Front Entrance, Living Room, Garage, Hallway, Office",
    contact_name: "Primary Contact",
    contact_email: state?.user?.email || "",
    sound_enabled: true,
  });

  const steps = [
    ["Name your panel", <Field label="Panel name" value={form.panel_name} set={(v) => setForm({ ...form, panel_name: v })} />],
    ["Name your home/location", <Field label="Location name" value={form.location_name} set={(v) => setForm({ ...form, location_name: v })} />],
    ["Choose PIN length", <SelectField label="PIN length" value={form.pin_length} options={[4, 6]} set={(v) => setForm({ ...form, pin_length: Number(v) })} />],
    ["Set demo user PIN", <Field label="User PIN" value={form.user_pin} set={(v) => setForm({ ...form, user_pin: v.replace(/\D/g, "").slice(0, 6) })} />],
    ["Set admin PIN", <Field label="Admin PIN" value={form.admin_pin} set={(v) => setForm({ ...form, admin_pin: v.replace(/\D/g, "").slice(0, 6) })} />],
    ["Add emergency contacts", <><Field label="Contact name" value={form.contact_name} set={(v) => setForm({ ...form, contact_name: v })} /><Field label="Contact email" value={form.contact_email} set={(v) => setForm({ ...form, contact_email: v })} /></>],
    ["Add rooms", <Field label="Rooms, comma separated" value={form.rooms} set={(v) => setForm({ ...form, rooms: v })} />],
    ["Choose demo devices", <p className="alarm-muted">The full default SafeBase demo device set will be installed: sensors, cameras, siren, lock, keypad, battery, and Wi-Fi module.</p>],
    ["Choose sound settings", <label className="alarm-pill"><input type="checkbox" checked={form.sound_enabled} onChange={(e) => setForm({ ...form, sound_enabled: e.target.checked })} /> Sound enabled</label>],
    ["Test alarm sounds", <div className="alarm-actions"><button className="alarm-btn" onClick={() => audio.tone("security", .45)}>Security siren</button><button className="alarm-btn" onClick={() => audio.tone("fire", .45)}>Fire tone</button><button className="alarm-btn" onClick={() => audio.tone("warning", .2)}>Warning chirp</button></div>],
    ["Finish setup", <p className="alarm-muted">Finish setup and open the dashboard. You can edit everything later from Settings.</p>],
  ];

  async function finish() {
    await onSave({
      panel_name: form.panel_name,
      location_name: form.location_name,
      pin_length: form.pin_length,
      user_pin: form.user_pin,
      admin_pin: form.admin_pin,
      rooms: form.rooms.split(",").map((room) => room.trim()).filter(Boolean),
      contacts: form.contact_email ? [{ name: form.contact_name, email: form.contact_email, type: "Family", role: "Primary" }] : [],
      sound_settings: { sound_enabled: form.sound_enabled },
    });
  }

  return (
    <div className="alarm-shell">
      <div className="alarm-wizard">
        <div className="alarm-brand"><span className="alarm-logo"><Shield size={24} /></span><span>SafeBase Setup Wizard</span></div>
        <div className="alarm-step-row">{steps.map((_, index) => <span key={index} className={index <= step ? "active" : ""} />)}</div>
        <div className="alarm-panel-card">
          <p className="alarm-kicker">Step {step + 1} of {steps.length}</p>
          <h1>{steps[step][0]}</h1>
          <div className="alarm-form-grid">{steps[step][1]}</div>
          <div className="alarm-actions" style={{ marginTop: 20 }}>
            <button className="alarm-btn ghost" disabled={step === 0} onClick={() => setStep(step - 1)}>Back</button>
            {step < steps.length - 1 ? <button className="alarm-btn primary" onClick={() => setStep(step + 1)}>Next</button> : <button className="alarm-btn primary" onClick={finish}>Finish setup</button>}
          </div>
        </div>
      </div>
    </div>
  );
}

function Field({ label, value, set, type = "text" }) {
  return <div className="alarm-field"><label>{label}</label><input type={type} value={value || ""} onChange={(e) => set(e.target.value)} /></div>;
}

function SelectField({ label, value, options, set }) {
  return <div className="alarm-field"><label>{label}</label><select value={value} onChange={(e) => set(e.target.value)}>{options.map((option) => <option key={option} value={option}>{option}</option>)}</select></div>;
}

function DashboardApp({ initialState, onLogout }) {
  const [state, setState] = useState(initialState);
  const [tab, setTab] = useState("panel");
  const [pinAction, setPinAction] = useState(null);
  const [filter, setFilter] = useState("all");
  const [deviceFilter, setDeviceFilter] = useState("all");
  const [forms, setForms] = useState({});
  const [now, setNow] = useState(new Date());

  const settings = state?.settings || {};
  const panel = state?.panel || {};
  const status = panel.status || "disarmed";

  const addLocalEvent = useCallback((type, title, severity = "info", category = "system", extra = {}) => {
    setState((prev) => ({
      ...prev,
      events: [{
        id: `local-${Date.now()}`,
        type,
        title,
        severity,
        category,
        status: severity === "critical" ? "active" : "resolved",
        created_at: new Date().toISOString(),
        demo_disclaimer: DISCLAIMER,
        ...extra,
      }, ...(prev?.events || [])],
    }));
  }, []);

  const audio = useAlarmAudio(settings, addLocalEvent);

  const refresh = useCallback(async () => {
    const { data } = await apiClient().get("/state");
    setState(data);
  }, []);

  const updateState = useCallback(async (payload) => {
    const { data } = await apiClient().put("/state", payload);
    setState(data);
  }, []);

  async function saveSetup(payload) {
    const { data } = await apiClient().post("/setup", payload);
    setState(data);
  }

  const triggerAlert = useCallback((nextStatus, title, message, device) => {
    const eventType = nextStatus;
    const tone = nextStatus === "alarm_triggered" ? "security" : nextStatus.replace("_alert", "");
    audio.unmute();
    updateState({
      status: nextStatus,
      active_alert: { title, message, device_name: device?.name, disclaimer: DISCLAIMER },
      muted: false,
      event: {
        type: eventType,
        title,
        message,
        device_id: device?.id,
        device_name: device?.name,
        severity: "critical",
        status: "active",
        category: eventCategory({ type: eventType }),
        notify: true,
      },
    });
    audio.playLoop(tone);
  }, [audio, updateState]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!CRITICAL_STATUSES.has(status)) return;
    const tone = status.replace("_alert", "").replace("alarm_triggered", "security");
    audio.playLoop(tone);
    return () => audio.stopLoop();
  }, [audio, status]);

  useEffect(() => {
    if (!DELAY_STATUSES.has(status)) return undefined;
    const interval = window.setInterval(() => {
      setState((prev) => {
        const seconds = Math.max(0, Number(prev?.panel?.countdown_seconds || 0) - 1);
        const next = { ...prev, panel: { ...prev.panel, countdown_seconds: seconds } };
        if (settings.countdown_beeps) audio.tone("countdown", seconds <= 10 ? .16 : .09);
        if (seconds === 0) {
          window.clearInterval(interval);
          if (prev.panel.status === "exit_delay") {
            const target = prev.panel.target_status || "armed_stay";
            updateState({ status: target, countdown_seconds: 0, event: { type: target, title: `System ${STATUS_LABELS[target]}`, severity: "info", category: "security", status: "resolved", notify: true } });
          } else {
            triggerAlert("alarm_triggered", "Entry delay expired", "Security siren triggered after entry delay.");
          }
        }
        return next;
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [audio, settings.countdown_beeps, status, triggerAlert, updateState]);

  if (!panel.setup_complete) {
    return <SetupWizard state={state} onSave={saveSetup} audio={audio} />;
  }

  function requestArm(target) {
    setPinAction({ title: `Enter PIN to ${STATUS_LABELS[target]}`, kind: "user", onSuccess: () => startExitDelay(target) });
  }

  function startExitDelay(target) {
    audio.unmute();
    updateState({
      status: "exit_delay",
      target_status: target,
      countdown_type: "exit",
      countdown_seconds: Number(settings.exit_delay_seconds || 45),
      active_alert: null,
      muted: false,
      event: { type: "exit_delay_started", title: `Exit delay started for ${STATUS_LABELS[target]}`, severity: "info", category: "security", status: "resolved" },
    });
    setPinAction(null);
  }

  function disarm() {
    setPinAction({ title: "Enter PIN to disarm or cancel alert", kind: "user", onSuccess: () => {
      audio.stopLoop();
      audio.unmute();
      updateState({
        status: "disarmed",
        target_status: null,
        countdown_type: null,
        countdown_seconds: 0,
        active_alert: null,
        muted: false,
        event: { type: "disarmed", title: "System disarmed", severity: "info", category: "security", status: "resolved", notify: true },
      });
      setPinAction(null);
    } });
  }

  function handleDeviceLogic(device, nextStatus) {
    const type = String(device.type || "").toLowerCase();
    if (nextStatus === "Smoke Detected") return triggerAlert("fire_alert", "Fire alert", `${device.name} reported smoke detected.`, device);
    if (nextStatus === "CO Detected") return triggerAlert("emergency_alert", "Emergency alert", `${device.name} reported carbon monoxide detected.`, device);
    if (nextStatus === "Leaking") return addLocalEvent("water_leak", `${device.name} reported leaking`, "warning", "device", { device_name: device.name });
    const isDoor = type.includes("door");
    const isMotion = type.includes("motion");
    if ((status === "armed_away" && (isDoor || isMotion)) || (status === "armed_stay" && isDoor)) {
      updateState({
        status: "entry_delay",
        countdown_type: "entry",
        countdown_seconds: Number(settings.entry_delay_seconds || 30),
        event: { type: "entry_delay_started", title: `Entry delay started by ${device.name}`, device_id: device.id, device_name: device.name, severity: "warning", category: "security", status: "active" },
      });
    }
  }

  async function updateDevice(device, update) {
    const { data } = await apiClient().put(`/devices/${device.id}`, update);
    setState(data);
    if (update.status) handleDeviceLogic(device, update.status);
  }

  async function createDevice() {
    const form = forms.device || {};
    const { data } = await apiClient().post("/devices", { name: form.name || "Custom Demo Device", type: form.type || "Custom", room: form.room || "Unassigned", status: "Normal" });
    setState((prev) => ({ ...prev, devices: [...(prev.devices || []), data] }));
    setForms({ ...forms, device: {} });
    refresh();
  }

  async function deleteDevice(device) {
    const { data } = await apiClient().delete(`/devices/${device.id}`);
    setState(data);
  }

  async function saveSettings() {
    const next = forms.settings || settings;
    const { data } = await apiClient().put("/settings", { settings: next });
    setState(data);
    setForms({ ...forms, settings: null });
  }

  async function addContact() {
    const contact = forms.contact || {};
    await apiClient().post("/contacts", { name: contact.name || "Emergency Contact", role: contact.role || "Family", phone: contact.phone || "", email: contact.email || null, type: contact.type || "Family" });
    setForms({ ...forms, contact: {} });
    refresh();
  }

  async function addUser() {
    const user = forms.user || {};
    await apiClient().post("/users", { email: user.email, name: user.name || user.email, password: user.password || "SafeBaseDemo!2026", role: user.role || "family", pin: user.pin || "1234", admin_pin: user.admin_pin || "9999", active: true });
    setForms({ ...forms, user: {} });
    refresh();
  }

  async function toggleUser(user) {
    const { data } = await apiClient().put(`/users/${user.id}`, { active: !user.active });
    setState(data);
  }

  async function logout() {
    await apiClient().post("/auth/logout");
    onLogout();
  }

  const visibleEvents = (state.events || []).filter((event) => filter === "all" || (filter === "critical" ? event.severity === "critical" : eventCategory(event) === filter));
  const deviceTypes = ["all", ...Array.from(new Set((state.devices || []).map((device) => device.type)))];
  const visibleDevices = (state.devices || []).filter((device) => deviceFilter === "all" || device.type === deviceFilter);
  const editableSettings = forms.settings || settings;

  return (
    <div className="alarm-shell alarm-app" onPointerDown={audio.init}>
      <aside className="alarm-sidebar">
        <div className="alarm-brand"><span className="alarm-logo"><Shield size={22} /></span><span>SafeBase</span></div>
        <div className="alarm-demo-banner">Demo mode. No emergency services are contacted.</div>
        <nav className="alarm-nav">{navItems.map(([key, label, Icon]) => <button key={key} className={`alarm-btn ghost ${tab === key ? "active" : ""}`} onClick={() => setTab(key)}><Icon size={17} /> {label}</button>)}</nav>
        <button className="alarm-btn ghost" onClick={logout}><LogOut size={17} /> Logout</button>
      </aside>
      <main className="alarm-main">
        {tab === "panel" && <PanelView panel={panel} settings={settings} now={now} requestArm={requestArm} disarm={disarm} setTab={setTab} audio={audio} />}
        {tab === "devices" && <DevicesView devices={visibleDevices} deviceTypes={deviceTypes} filter={deviceFilter} setFilter={setDeviceFilter} updateDevice={updateDevice} deleteDevice={deleteDevice} forms={forms} setForms={setForms} createDevice={createDevice} />}
        {tab === "cameras" && <CamerasView devices={state.devices || []} addLocalEvent={addLocalEvent} />}
        {tab === "alerts" && <AlertsView events={visibleEvents} filter={filter} setFilter={setFilter} />}
        {tab === "emergency" && <EmergencyView triggerAlert={triggerAlert} disarm={disarm} contacts={state.contacts || []} />}
        {tab === "contacts" && <ContactsView contacts={state.contacts || []} forms={forms} setForms={setForms} addContact={addContact} />}
        {tab === "health" && <HealthView devices={state.devices || []} settings={settings} />}
        {tab === "commercial" && <CommercialView settings={editableSettings} setSettings={(next) => setForms({ ...forms, settings: next })} saveSettings={saveSettings} events={state.events || []} />}
        {tab === "settings" && <SettingsView settings={editableSettings} setSettings={(next) => setForms({ ...forms, settings: next })} saveSettings={() => setPinAction({ title: "Enter admin PIN to save settings", kind: "admin", onSuccess: () => { setPinAction(null); saveSettings(); } })} audio={audio} />}
        {tab === "admin" && <AdminView users={state.users || []} forms={forms} setForms={setForms} addUser={addUser} toggleUser={toggleUser} />}
      </main>
      {CRITICAL_STATUSES.has(status) && <AlertScreen panel={panel} disarm={disarm} mute={() => { audio.mute(); updateState({ muted: true, event: { type: "sound_muted", title: "Alert sound muted", severity: "warning", category: "sound", status: "resolved" } }); }} />}
      {pinAction && <PinModal title={pinAction.title} kind={pinAction.kind} length={settings.pin_length} onCancel={() => setPinAction(null)} onSuccess={pinAction.onSuccess} audio={audio} />}
    </div>
  );
}

function PanelView({ panel, settings, now, requestArm, disarm, setTab, audio }) {
  const status = panel.status || "disarmed";
  return (
    <div className="alarm-dashboard">
      <div className="alarm-header">
        <div><p className="alarm-kicker">{panel.location_name || "Demo Home"}</p><h1>{panel.panel_name || "SafeBase Panel"}</h1></div>
        <div className="alarm-panel-card"><strong>{now.toLocaleTimeString()}</strong><p className="alarm-muted">{now.toLocaleDateString()} - Weather placeholder: 72F Clear</p></div>
      </div>
      <section className="alarm-state">
        <div className={`alarm-status-panel ${statusClass(status)}`}>
          <span className="alarm-muted">System status</span>
          <div className="alarm-status-text">{STATUS_LABELS[status] || status}</div>
          {DELAY_STATUSES.has(status) && <h2>{panel.countdown_seconds || 0}s</h2>}
          {panel.active_alert?.message && <p>{panel.active_alert.message}</p>}
        </div>
        <div className="alarm-panel-card">
          <h3>Controls</h3>
          <div className="alarm-control-grid">
            <button className="alarm-btn primary" onClick={() => requestArm("armed_stay")}><Home size={20} /> Arm Stay</button>
            <button className="alarm-btn primary" onClick={() => requestArm("armed_away")}><Shield size={20} /> Arm Away</button>
            <button className="alarm-btn safe" onClick={disarm}><ShieldCheck size={20} /> Disarm</button>
            <button className="alarm-btn danger" onClick={() => setTab("emergency")}><ShieldAlert size={20} /> Emergency</button>
            <button className="alarm-btn ghost" onClick={() => setTab("cameras")}><Camera size={20} /> Cameras</button>
            <button className="alarm-btn ghost" onClick={() => setTab("devices")}><Radio size={20} /> Devices</button>
            <button className="alarm-btn ghost" onClick={() => setTab("alerts")}><Bell size={20} /> Alerts</button>
            <button className="alarm-btn ghost" onClick={() => setTab("settings")}><Settings size={20} /> Settings</button>
          </div>
          <div className="alarm-actions" style={{ marginTop: 12 }}>
            <button className="alarm-btn ghost" onClick={() => audio.tone("keypad", .08)}>Test keypad beep</button>
            <span className="alarm-pill"><Volume2 size={14} /> Volume {settings.alarm_volume}%</span>
          </div>
        </div>
      </section>
      <div className="alarm-feature-grid">
        <div className="alarm-panel-card"><h3>Entry delay</h3><p>{settings.entry_delay_seconds || 30} seconds</p></div>
        <div className="alarm-panel-card"><h3>Exit delay</h3><p>{settings.exit_delay_seconds || 45} seconds</p></div>
        <div className="alarm-panel-card"><h3>Kiosk mode</h3><p>{settings.kiosk_mode ? "Enabled" : "Disabled"}</p></div>
        <div className="alarm-panel-card"><h3>Demo monitoring</h3><p className="alarm-muted">{DISCLAIMER}</p></div>
      </div>
    </div>
  );
}

function DevicesView({ devices, deviceTypes, filter, setFilter, updateDevice, deleteDevice, forms, setForms, createDevice }) {
  const statusOptions = ["Closed", "Open", "Clear", "Motion", "Online", "Offline", "Locked", "Unlocked", "Smoke Detected", "CO Detected", "Leaking", "Normal", "Low Battery"];
  return (
    <section>
      <div className="alarm-section-title"><h2>Devices</h2><SelectField label="Filter" value={filter} options={deviceTypes} set={setFilter} /></div>
      <div className="alarm-card-grid">
        {devices.map((device) => <div className="alarm-panel-card" key={device.id}>
          <h3>{device.name}</h3>
          <p className="alarm-muted">{device.type} - {device.room}</p>
          <div className="alarm-actions"><span className="alarm-pill">{device.online ? "Online" : "Offline"}</span><span className="alarm-pill">{device.battery}</span><span className="alarm-pill">{device.signal}</span></div>
          <div className="alarm-form-grid" style={{ marginTop: 12 }}>
            <SelectField label="Status" value={device.status} options={statusOptions} set={(v) => updateDevice(device, { status: v })} />
            <Field label="Rename" value={device.name} set={(v) => updateDevice(device, { name: v })} />
            <Field label="Room" value={device.room} set={(v) => updateDevice(device, { room: v })} />
          </div>
          <p className="alarm-muted">Last updated: {formatDate(device.updated_at)}</p>
          {device.custom && <button className="alarm-btn danger" onClick={() => deleteDevice(device)}><Trash2 size={16} /> Delete custom device</button>}
        </div>)}
      </div>
      <div className="alarm-panel-card" style={{ marginTop: 12 }}>
        <h3>Add custom demo device</h3>
        <div className="alarm-form-grid">
          <Field label="Name" value={forms.device?.name || ""} set={(v) => setForms({ ...forms, device: { ...(forms.device || {}), name: v } })} />
          <Field label="Type" value={forms.device?.type || ""} set={(v) => setForms({ ...forms, device: { ...(forms.device || {}), type: v } })} />
          <Field label="Room" value={forms.device?.room || ""} set={(v) => setForms({ ...forms, device: { ...(forms.device || {}), room: v } })} />
        </div>
        <button className="alarm-btn primary" onClick={createDevice}><Plus size={16} /> Add device</button>
      </div>
    </section>
  );
}

function CamerasView({ devices, addLocalEvent }) {
  const cameras = devices.filter((device) => String(device.type || "").toLowerCase().includes("camera"));
  return (
    <section>
      <div className="alarm-section-title"><h2>Cameras</h2><span className="alarm-pill">Live preview placeholder</span></div>
      <div className="alarm-card-grid">
        {(cameras.length ? cameras : [{ id: "front", name: "Front Camera" }, { id: "driveway", name: "Driveway Camera" }]).map((camera) => (
          <div className="alarm-panel-card" key={camera.id}>
            <h3>{camera.name}</h3>
            <div className="alarm-status-orb" style={{ minHeight: 190 }}><Camera size={54} /><span>Live preview placeholder</span></div>
            <p className="alarm-muted">Future camera stream integration can attach a secure WebRTC/HLS preview here.</p>
            <div className="alarm-actions">
              {["View", "Recordings placeholder", "Snapshot placeholder", "Motion Events placeholder"].map((label) => <button className="alarm-btn ghost" key={label} onClick={() => addLocalEvent("camera_placeholder", `${camera.name}: ${label}`, "info", "device")}>{label}</button>)}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function AlertsView({ events, filter, setFilter }) {
  return (
    <section>
      <div className="alarm-section-title"><h2>Alerts and Event History</h2><a className="alarm-btn ghost" href={`${API}/events/export.csv`}><Download size={16} /> Export CSV</a></div>
      <div className="alarm-tabs">{eventFilters.map((item) => <button className={`alarm-btn ghost ${filter === item ? "active" : ""}`} key={item} onClick={() => setFilter(item)}>{item}</button>)}</div>
      <div className="alarm-list">{events.map((event) => <div className="alarm-event" key={event.id}>
        <span className={`alarm-severity ${event.severity}`} />
        <div><strong>{event.title}</strong><p className="alarm-muted">{formatDate(event.created_at)} - {event.device_name || event.user_name || eventCategory(event)} - {event.message}</p></div>
        <span className="alarm-pill">{event.status}</span>
      </div>)}</div>
    </section>
  );
}

function EmergencyView({ triggerAlert, disarm, contacts }) {
  const map = [
    ["Panic", ShieldAlert, "panic_alert", "Panic alert", "Panic button was held and confirmed."],
    ["Fire", Flame, "fire_alert", "Fire alert", "Fire emergency button was held and confirmed."],
    ["Medical", HeartPulse, "medical_alert", "Medical alert", "Medical emergency button was held and confirmed."],
    ["Emergency", AlertTriangle, "emergency_alert", "Emergency alert", "Emergency button was held and confirmed."],
  ];
  return (
    <section>
      <div className="alarm-section-title"><h2>Emergency</h2><button className="alarm-btn safe" onClick={disarm}>Cancel Alert / Disarm</button></div>
      <div className="alarm-demo-banner">{DISCLAIMER}</div>
      <div className="alarm-control-grid" style={{ marginTop: 12 }}>{map.map(([label, Icon, status, title, message]) => <HoldButton key={label} label={label} icon={Icon} tone={status} onConfirm={() => triggerAlert(status, title, message)} />)}</div>
      <div className="alarm-panel-card" style={{ marginTop: 12 }}><h3>Contacts that would be notified</h3>{contacts.length ? contacts.map((c) => <span className="alarm-pill" key={c.id}><Mail size={14} /> {c.name} {c.email}</span>) : <p className="alarm-muted">No contacts yet.</p>}</div>
    </section>
  );
}

function ContactsView({ contacts, forms, setForms, addContact }) {
  return (
    <section>
      <div className="alarm-section-title"><h2>Emergency Contacts</h2></div>
      <div className="alarm-card-grid">{contacts.map((contact) => <div className="alarm-panel-card" key={contact.id}><h3>{contact.name}</h3><p className="alarm-muted">{contact.role} - {contact.type}</p><p>{contact.phone || "No phone"}<br />{contact.email || "No email"}</p></div>)}</div>
      <div className="alarm-panel-card" style={{ marginTop: 12 }}>
        <h3>Add contact</h3>
        <div className="alarm-form-grid">
          <Field label="Name" value={forms.contact?.name || ""} set={(v) => setForms({ ...forms, contact: { ...(forms.contact || {}), name: v } })} />
          <Field label="Role" value={forms.contact?.role || ""} set={(v) => setForms({ ...forms, contact: { ...(forms.contact || {}), role: v } })} />
          <Field label="Phone" value={forms.contact?.phone || ""} set={(v) => setForms({ ...forms, contact: { ...(forms.contact || {}), phone: v } })} />
          <Field label="Email" value={forms.contact?.email || ""} set={(v) => setForms({ ...forms, contact: { ...(forms.contact || {}), email: v } })} />
          <SelectField label="Type" value={forms.contact?.type || "Family"} options={["Family", "Neighbor", "Installer", "Monitoring Provider Placeholder", "Property Manager"]} set={(v) => setForms({ ...forms, contact: { ...(forms.contact || {}), type: v } })} />
        </div>
        <button className="alarm-btn primary" onClick={addContact}><Plus size={16} /> Add contact</button>
      </div>
    </section>
  );
}

function HealthView({ devices, settings }) {
  const offline = devices.filter((device) => !device.online || device.status === "Offline").length;
  return (
    <section>
      <div className="alarm-section-title"><h2>System Health</h2><span className="alarm-pill">App version demo-1.0</span></div>
      <div className="alarm-card-grid">
        {[["Wi-Fi status", "Online placeholder", Wifi], ["Cloud sync", "Ready placeholder", Smartphone], ["Backup battery", "Normal placeholder", Activity], ["Panel battery", "94% placeholder", Activity], ["Siren status", settings.siren_enabled ? "Enabled" : "Disabled", Volume2], ["Sensor health", `${devices.length - offline}/${devices.length} online`, Radio], ["Last system test", "Not run yet", CheckCircle2], ["Last cloud sync", "Demo mode local state", Activity], ["Home Assistant", "Connection placeholder", MonitorCog], ["Monitoring provider", "Placeholder/demo only", ShieldAlert]].map(([title, text, Icon]) => <div className="alarm-panel-card" key={title}><Icon size={24} /><h3>{title}</h3><p className="alarm-muted">{text}</p></div>)}
      </div>
    </section>
  );
}

function CommercialView({ settings, setSettings, saveSettings, events }) {
  const zones = settings.zones || ["Front Entrance", "Main Hall", "Office", "Gym", "Storage Room", "Lobby", "Back Door"];
  const bypassed = settings.bypassed_zones || [];
  function toggleZone(zone) {
    const next = bypassed.includes(zone) ? bypassed.filter((item) => item !== zone) : [...bypassed, zone];
    setSettings({ ...settings, commercial_mode: true, bypassed_zones: next });
  }
  return (
    <section>
      <div className="alarm-section-title"><h2>Commercial Mode</h2><a className="alarm-btn ghost" href={`${API}/events/export.csv`}><Download size={16} /> Export history CSV</a></div>
      <div className="alarm-demo-banner">Commercial mode is demo-only and is not connected to emergency services or protected commercial/school alarm systems.</div>
      <div className="alarm-card-grid" style={{ marginTop: 12 }}>
        {zones.map((zone) => <div className="alarm-panel-card" key={zone}><h3>{zone}</h3><p className="alarm-muted">{bypassed.includes(zone) ? "Bypassed" : "Active"}</p><button className="alarm-btn warning" onClick={() => toggleZone(zone)}>Bypass with admin PIN</button></div>)}
      </div>
      <div className="alarm-card-grid" style={{ marginTop: 12 }}>
        {["Scheduled arming/disarming placeholder", "Multiple keypad panels placeholder", "Installer dashboard placeholder", "System test mode", "Walk test mode", "Monitoring Provider placeholder/demo only"].map((item) => <div className="alarm-panel-card" key={item}><h3>{item}</h3><p className="alarm-muted">Ready for future integration.</p></div>)}
      </div>
      <p className="alarm-muted">{events.length} commercial-style events available in history.</p>
      <button className="alarm-btn primary" onClick={saveSettings}>Save commercial settings</button>
    </section>
  );
}

function SettingsView({ settings, setSettings, saveSettings, audio }) {
  const set = (key, value) => setSettings({ ...settings, [key]: value });
  const soundTests = [["Security siren", "security"], ["Fire tone", "fire"], ["Panic tone", "panic"], ["Medical tone", "medical"], ["Emergency tone", "emergency"], ["Keypad beep", "keypad"], ["Warning chirp", "warning"]];
  return (
    <section>
      <div className="alarm-section-title"><h2>Settings</h2><button className="alarm-btn primary" onClick={saveSettings}><Lock size={16} /> Save with admin PIN</button></div>
      <div className="alarm-form-grid">
        <Field label="Panel name" value={settings.panel_name} set={(v) => set("panel_name", v)} />
        <Field label="Home/location name" value={settings.location_name} set={(v) => set("location_name", v)} />
        <Field label="Exit delay seconds" type="number" value={settings.exit_delay_seconds} set={(v) => set("exit_delay_seconds", Number(v))} />
        <Field label="Entry delay seconds" type="number" value={settings.entry_delay_seconds} set={(v) => set("entry_delay_seconds", Number(v))} />
        <SelectField label="PIN length" value={settings.pin_length || 4} options={[4, 6]} set={(v) => set("pin_length", Number(v))} />
        <SelectField label="Theme mode" value={settings.theme || "dark"} options={["dark", "light"]} set={(v) => set("theme", v)} />
        <Field label="Home Assistant URL" value={settings.home_assistant_url || ""} set={(v) => set("home_assistant_url", v)} />
        <Field label="Long-lived access token" value={settings.home_assistant_token || ""} set={(v) => set("home_assistant_token", v)} />
      </div>
      <div className="alarm-card-grid" style={{ marginTop: 12 }}>
        {[["Sound on/off", "sound_enabled"], ["Siren on/off", "siren_enabled"], ["Keypad beeps", "keypad_beeps"], ["Countdown beeps", "countdown_beeps"], ["Emergency alert sounds", "emergency_sounds"], ["Demo mode", "demo_mode"], ["Kiosk mode", "kiosk_mode"], ["Push notifications", "push_notifications"], ["Email alerts", "email_alerts"], ["SMS alerts", "sms_alerts"]].map(([label, key]) => <label className="alarm-panel-card" key={key}><input type="checkbox" checked={Boolean(settings[key])} onChange={(e) => set(key, e.target.checked)} /> <strong>{label}</strong></label>)}
      </div>
      <div className="alarm-panel-card" style={{ marginTop: 12 }}>
        <h3>Alarm volume: {settings.alarm_volume}%</h3>
        <input type="range" min="0" max="100" value={settings.alarm_volume || 75} onChange={(e) => set("alarm_volume", Number(e.target.value))} />
        <div className="alarm-actions">{soundTests.map(([label, tone]) => <button className="alarm-btn ghost" key={tone} onClick={() => audio.tone(tone, .35)}>{label}</button>)}</div>
      </div>
      <div className="alarm-panel-card" style={{ marginTop: 12 }}>
        <h3>Home Assistant integration structure</h3>
        <p className="alarm-muted">Current test result is placeholder-only: future REST calls will use GET /api/states and alarm_control_panel service posts.</p>
        <button className="alarm-btn ghost" onClick={() => homeAssistant.testConnection().then((r) => window.alert(r.message))}>Test connection placeholder</button>
      </div>
    </section>
  );
}

function AdminView({ users, forms, setForms, addUser, toggleUser }) {
  return (
    <section>
      <div className="alarm-section-title"><h2>Admin Panel</h2><span className="alarm-pill">Alarm users only</span></div>
      <div className="alarm-card-grid">{users.map((user) => <div className="alarm-panel-card" key={user.id}><h3>{user.name}</h3><p className="alarm-muted">{user.email} - {user.role}</p><span className="alarm-pill">{user.active ? "Active" : "Inactive"}</span><button className="alarm-btn warning" onClick={() => toggleUser(user)}>{user.active ? "Deactivate" : "Activate"}</button></div>)}</div>
      <div className="alarm-panel-card" style={{ marginTop: 12 }}>
        <h3>Add alarm user</h3>
        <div className="alarm-form-grid">
          <Field label="Name" value={forms.user?.name || ""} set={(v) => setForms({ ...forms, user: { ...(forms.user || {}), name: v } })} />
          <Field label="Email" value={forms.user?.email || ""} set={(v) => setForms({ ...forms, user: { ...(forms.user || {}), email: v } })} />
          <Field label="Temporary password" value={forms.user?.password || ""} set={(v) => setForms({ ...forms, user: { ...(forms.user || {}), password: v } })} />
          <Field label="PIN" value={forms.user?.pin || ""} set={(v) => setForms({ ...forms, user: { ...(forms.user || {}), pin: v } })} />
          <SelectField label="Role" value={forms.user?.role || "family"} options={["owner", "family", "installer_admin"]} set={(v) => setForms({ ...forms, user: { ...(forms.user || {}), role: v } })} />
        </div>
        <button className="alarm-btn primary" onClick={addUser}><Plus size={16} /> Add user</button>
      </div>
    </section>
  );
}

function AlertScreen({ panel, disarm, mute }) {
  const title = panel.active_alert?.title || STATUS_LABELS[panel.status] || "Alert";
  return (
    <div className="alarm-alert-screen">
      <div className="alarm-alert-screen-inner">
        <AlertTriangle size={72} />
        <h2>{title}</h2>
        <p>{panel.active_alert?.message || "A SafeBase demo alert is active."}</p>
        <div className="alarm-demo-banner">{DISCLAIMER}</div>
        <div className="alarm-actions" style={{ justifyContent: "center" }}>
          <button className="alarm-btn ghost" onClick={mute}><Volume2 size={18} /> Mute sound</button>
          <button className="alarm-btn safe" onClick={disarm}><ShieldCheck size={18} /> Cancel Alert / Disarm</button>
        </div>
      </div>
    </div>
  );
}

export default function SafeBasePanel() {
  const [mode, setMode] = useState("loading");
  const [state, setState] = useState(null);

  const load = useCallback(async () => {
    try {
      const { data } = await apiClient().get("/auth/me");
      setState(data);
      setMode("app");
    } catch {
      setMode(window.location.pathname.includes("/login") ? "login" : "landing");
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function demoLogin() {
    const { data } = await apiClient().post("/auth/demo", {});
    setState(data);
    setMode("app");
    window.history.replaceState(null, "", "/alarm/panel");
  }

  if (mode === "loading") return <div className="alarm-shell alarm-login"><div className="alarm-panel-card"><h2>Loading SafeBase Panel...</h2></div></div>;
  if (mode === "landing") return <Landing onDemo={demoLogin} onLogin={() => { setMode("login"); window.history.replaceState(null, "", "/alarm/login"); }} />;
  if (mode === "login") return <Login onDemo={demoLogin} onAuthenticated={(data) => { setState(data); setMode("app"); window.history.replaceState(null, "", "/alarm/panel"); }} />;
  return <DashboardApp initialState={state} onLogout={() => { setState(null); setMode("landing"); window.history.replaceState(null, "", "/alarm"); }} />;
}
