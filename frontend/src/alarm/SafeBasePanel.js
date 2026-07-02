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
  MessageSquare,
  Mic,
  MonitorCog,
  MoreHorizontal,
  PanelTop,
  PhoneCall,
  Plus,
  Radio,
  Send,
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
  X,
  XCircle,
  Zap,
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
  ["operator", "Alarms", MonitorCog],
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
  ["Smart hub dashboard", "One connected command center for security, cameras, devices, routines, and alerts."],
  ["Panic/fire/medical demo alerts", "Press-and-hold emergency buttons with local-only event records."],
  ["Realistic local sirens", "Browser-safe Web Audio sirens, chimes, countdown beeps, and warning chirps."],
  ["Device ecosystem", "Door/window sensors, motion, glass break, smoke/CO, water, locks, garage, battery, and Wi-Fi."],
  ["Camera and talk placeholders", "Live-view cards, recording placeholders, motion events, and future two-way talk."],
  ["Deterrence mode", "Light/sound deterrence placeholders for demo perimeter events."],
  ["Always-ready health", "Battery backup, Wi-Fi/cloud sync, cellular fallback placeholder, and panel health."],
  ["Installer-ready structure", "Admin/users, setup wizard, commercial zones, and Home Assistant-ready modules."],
];

const pricing = [
  ["Home", "$19/mo", "Tablet alarm panel demo for homes and families."],
  ["Pro", "$49/mo", "Contacts, alerts, cameras, health, and commercial-ready controls."],
  ["Installer", "$149/mo", "Multi-site and installer placeholders for future expansion."],
];

const eventFilters = ["all", "security", "fire", "medical", "panic", "emergency", "system", "device", "sound", "critical"];

const smartHomeTiles = [
  ["Front door", "Locked", Lock],
  ["Garage", "Closed", Home],
  ["Thermostat", "72F", Activity],
  ["Porch camera", "Live placeholder", Camera],
  ["Perimeter deter", "Standby", Zap],
  ["Backup link", "Cellular placeholder", Wifi],
];

const settingsMenuItems = [
  ["devices", "Devices", PanelTop],
  ["admin", "Users", Users],
  ["operator", "Alarms", MonitorCog],
  ["emergency", "Security", Shield],
  ["settings", "General", Settings],
  ["health", "Support", HelpIcon],
];

const alarmTabKeys = new Set(navItems.map(([key]) => key));

function getCurrentAlarmPath() {
  return typeof window !== "undefined" ? window.location.pathname : "/alarm";
}

function getAlarmRouteTab(pathname = getCurrentAlarmPath()) {
  const alarmSegment = String(pathname || "").replace(/\/+$/, "").split("/alarm/")[1]?.split("/")[0];
  return alarmTabKeys.has(alarmSegment) ? alarmSegment : "";
}

function getAlarmInitialTab(user, pathname = getCurrentAlarmPath()) {
  const routeTab = getAlarmRouteTab(pathname);
  const isSuperAdmin = user?.role === "super_admin";
  if (isSuperAdmin && (!routeTab || routeTab === "panel" || routeTab === "login")) return "operator";
  if (routeTab) return routeTab;
  return isSuperAdmin ? "operator" : "panel";
}

function alarmPathForTab(tab) {
  return `/alarm/${tab || "panel"}`;
}

function getVisibleAlarmNavItems(role) {
  if (role !== "super_admin") return navItems;
  return navItems.filter(([key]) => !["panel", "emergency"].includes(key));
}

function HelpIcon(props) {
  return <MonitorCog {...props} />;
}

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

function getDelayTotalSeconds(status, settings) {
  return status === "entry_delay"
    ? Number(settings?.entry_delay_seconds || 30)
    : Number(settings?.exit_delay_seconds || 45);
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

function describeDeviceTrigger(status) {
  const normalized = String(status || "").toLowerCase();
  if (normalized === "open") return "opened";
  if (normalized === "motion") return "detected motion";
  if (normalized === "smoke detected") return "detected smoke";
  if (normalized === "co detected") return "detected carbon monoxide";
  if (normalized === "leaking") return "reported a leak";
  return normalized || "triggered";
}

function detectTabletPanelDevice() {
  if (typeof window === "undefined" || typeof navigator === "undefined") return false;
  const width = window.innerWidth || 0;
  const height = window.innerHeight || 0;
  const shortest = Math.min(width, height);
  const longest = Math.max(width, height);
  const coarsePointer = window.matchMedia?.("(pointer: coarse)")?.matches;
  const touchCapable = Number(navigator.maxTouchPoints || 0) > 1;
  const iPadDesktopMode = navigator.platform === "MacIntel" && touchCapable;
  const tabletViewport = shortest >= 600 && longest <= 1400;
  return Boolean((coarsePointer || touchCapable || iPadDesktopMode) && tabletViewport);
}

function useTabletPanelMode() {
  const [tabletMode, setTabletMode] = useState(false);
  useEffect(() => {
    const update = () => setTabletMode(detectTabletPanelDevice());
    update();
    window.addEventListener("resize", update);
    window.addEventListener("orientationchange", update);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("orientationchange", update);
    };
  }, []);
  return tabletMode;
}

function useAlarmAudio(settings, addLocalEvent) {
  const ctxRef = useRef(null);
  const loopRef = useRef(null);
  const previewStopRef = useRef(null);
  const mutedRef = useRef(false);
  const lastVoiceRef = useRef({ text: "", at: 0 });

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
    if (previewStopRef.current) {
      window.clearTimeout(previewStopRef.current);
      previewStopRef.current = null;
    }
  }, []);

  const playOscillator = useCallback((ctx, kind, startAt, duration, gainScale = 1) => {
    const volume = Math.max(0.02, Math.min(1, Number(settings?.alarm_volume || 75) / 100));
    const gain = ctx.createGain();
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const map = {
      keypad: [1040, "sine", 0.055],
      warning: [210, "square", 0.22],
      countdown: [930, "sine", 0.095],
      countdown_fast: [1240, "square", 0.13],
      security_low: [420, "sawtooth", 0.32],
      security_high: [1420, "sawtooth", 0.38],
      fire_low: [520, "square", 0.38],
      fire_high: [3100, "square", 0.32],
      panic_low: [520, "sawtooth", 0.32],
      panic_high: [1800, "sawtooth", 0.36],
      medical_low: [650, "triangle", 0.26],
      medical_high: [960, "triangle", 0.3],
      emergency_low: [410, "square", 0.34],
      emergency_high: [880, "square", 0.38],
    };
    const [freq, type, baseGain] = map[kind] || map.keypad;
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startAt);
    if (kind.includes("security")) {
      osc.frequency.exponentialRampToValueAtTime(kind.includes("low") ? 700 : 780, startAt + duration * 0.5);
      osc.frequency.exponentialRampToValueAtTime(kind.includes("low") ? 390 : 1480, startAt + duration);
    } else if (kind.includes("panic")) {
      osc.frequency.exponentialRampToValueAtTime(kind.includes("high") ? 620 : 1700, startAt + duration * 0.86);
    } else if (kind.includes("warning")) {
      osc.frequency.exponentialRampToValueAtTime(120, startAt + duration);
    }
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(kind.includes("fire") ? 3600 : 2800, startAt);
    gain.gain.setValueAtTime(0.0001, startAt);
    gain.gain.exponentialRampToValueAtTime(baseGain * volume * gainScale, startAt + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc.start(startAt);
    osc.stop(startAt + duration + 0.03);
  }, [settings]);

  const playNoiseBurst = useCallback((ctx, startAt, duration, gainScale = 1, filterFrequency = 1800) => {
    const volume = Math.max(0.02, Math.min(1, Number(settings?.alarm_volume || 75) / 100));
    const sampleRate = ctx.sampleRate;
    const frameCount = Math.max(1, Math.floor(sampleRate * duration));
    const buffer = ctx.createBuffer(1, frameCount, sampleRate);
    const channel = buffer.getChannelData(0);
    for (let index = 0; index < frameCount; index += 1) {
      channel[index] = (Math.random() * 2 - 1) * (1 - index / frameCount);
    }
    const source = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    source.buffer = buffer;
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(filterFrequency, startAt);
    filter.Q.setValueAtTime(2.8, startAt);
    gain.gain.setValueAtTime(0.0001, startAt);
    gain.gain.exponentialRampToValueAtTime(0.12 * volume * gainScale, startAt + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    source.start(startAt);
    source.stop(startAt + duration + 0.02);
  }, [settings]);

  const playSweep = useCallback((ctx, startAt, duration, fromFreq, toFreq, type = "sawtooth", gainScale = 1) => {
    const volume = Math.max(0.02, Math.min(1, Number(settings?.alarm_volume || 75) / 100));
    const gain = ctx.createGain();
    const primary = ctx.createOscillator();
    const secondary = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    primary.type = type;
    secondary.type = type === "square" ? "sawtooth" : "square";
    primary.frequency.setValueAtTime(fromFreq, startAt);
    primary.frequency.exponentialRampToValueAtTime(Math.max(50, toFreq), startAt + duration);
    secondary.frequency.setValueAtTime(fromFreq * 0.505, startAt);
    secondary.frequency.exponentialRampToValueAtTime(Math.max(45, toFreq * 0.505), startAt + duration);
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(3200, startAt);
    gain.gain.setValueAtTime(0.0001, startAt);
    gain.gain.exponentialRampToValueAtTime(0.28 * volume * gainScale, startAt + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
    primary.connect(filter);
    secondary.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    primary.start(startAt);
    secondary.start(startAt);
    primary.stop(startAt + duration + 0.03);
    secondary.stop(startAt + duration + 0.03);
  }, [settings]);

  const tone = useCallback((kind = "keypad", duration = 0.18) => {
    if (!settings?.sound_enabled || mutedRef.current) return;
    const ctx = init();
    if (!ctx) return;
    const alias = {
      security: "security_high",
      fire: "fire_high",
      panic: "panic_high",
      medical: "medical_high",
      emergency: "emergency_high",
    };
    playOscillator(ctx, alias[kind] || kind, ctx.currentTime, duration);
  }, [init, playOscillator, settings]);

  const playAlarmPattern = useCallback((kind = "security") => {
    if (!settings?.sound_enabled || mutedRef.current) return;
    const ctx = init();
    if (!ctx) return;
    const start = ctx.currentTime;
    if (kind === "fire") {
      [0, 0.42, 0.84].forEach((offset) => {
        playOscillator(ctx, "fire_high", start + offset, 0.29, 1);
        playOscillator(ctx, "fire_low", start + offset, 0.29, 0.44);
      });
      playNoiseBurst(ctx, start, 1.12, 0.35, 3200);
      return;
    }
    if (kind === "panic") {
      for (let index = 0; index < 6; index += 1) {
        playSweep(ctx, start + index * 0.14, 0.12, index % 2 ? 1800 : 520, index % 2 ? 560 : 1700, "sawtooth", 0.9);
      }
      playNoiseBurst(ctx, start + 0.02, 0.8, 0.26, 2200);
      return;
    }
    if (kind === "medical") {
      [0, 0.18, 0.56, 0.74].forEach((offset, index) => {
        playOscillator(ctx, index % 2 ? "medical_low" : "medical_high", start + offset, 0.13, 0.82);
      });
      return;
    }
    if (kind === "emergency") {
      playOscillator(ctx, "emergency_high", start, 0.36, 1);
      playOscillator(ctx, "emergency_low", start + 0.42, 0.36, 0.95);
      playNoiseBurst(ctx, start, 0.86, 0.2, 1500);
      return;
    }
    playSweep(ctx, start, 0.72, 420, 1500, "sawtooth", 1);
    playSweep(ctx, start + 0.64, 0.72, 1500, 420, "sawtooth", 1);
    playNoiseBurst(ctx, start, 1.28, 0.22, 1800);
  }, [init, playNoiseBurst, playOscillator, playSweep, settings]);

  const countdownBeep = useCallback((secondsRemaining, delayType = "exit") => {
    if (!settings?.sound_enabled || !settings?.countdown_beeps || mutedRef.current) return;
    const seconds = Number(secondsRemaining || 0);
    const fast = seconds <= 10;
    const final = seconds <= 3;
    tone(fast ? "countdown_fast" : "countdown", final ? 0.18 : 0.09);
    if (final) {
      window.setTimeout(() => tone("countdown_fast", 0.1), delayType === "entry" ? 95 : 150);
    }
  }, [settings, tone]);

  const playLoop = useCallback((kind) => {
    stopLoop();
    if (!settings?.sound_enabled || !settings?.siren_enabled) return;
    if (["panic", "medical", "emergency", "fire"].includes(kind) && !settings?.emergency_sounds) return;
    playAlarmPattern(kind);
    const intervalMs = {
      security: 1420,
      fire: 1500,
      panic: 880,
      medical: 1120,
      emergency: 900,
    }[kind] || 1420;
    loopRef.current = window.setInterval(() => playAlarmPattern(kind), intervalMs);
  }, [playAlarmPattern, settings, stopLoop]);

  const speak = useCallback((text, { interrupt = false, rate = 0.92 } = {}) => {
    if (!settings?.sound_enabled || mutedRef.current || !text || typeof window === "undefined" || !window.speechSynthesis) return;
    const now = Date.now();
    if (!interrupt && lastVoiceRef.current.text === text && now - lastVoiceRef.current.at < 3500) return;
    lastVoiceRef.current = { text, at: now };
    if (interrupt) window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = rate;
    utterance.pitch = 0.78;
    utterance.volume = Math.max(0.45, Math.min(1, Number(settings?.alarm_volume || 75) / 100));
    window.speechSynthesis.speak(utterance);
  }, [settings]);

  const previewAlarm = useCallback((kind) => {
    playLoop(kind);
    previewStopRef.current = window.setTimeout(stopLoop, 2600);
  }, [playLoop, stopLoop]);

  const mute = useCallback(() => {
    mutedRef.current = true;
    stopLoop();
    if (typeof window !== "undefined" && window.speechSynthesis) window.speechSynthesis.cancel();
    addLocalEvent?.("sound_muted", "Alarm sound muted", "warning", "sound");
  }, [addLocalEvent, stopLoop]);

  const unmute = useCallback(() => {
    mutedRef.current = false;
  }, []);

  useEffect(() => stopLoop, [stopLoop]);

  return useMemo(() => ({
    init,
    tone,
    countdownBeep,
    playLoop,
    previewAlarm,
    speak,
    stopLoop,
    mute,
    unmute,
  }), [countdownBeep, init, mute, playLoop, previewAlarm, speak, stopLoop, tone, unmute]);
}

function Landing({ onDemo, onLogin, onSignup }) {
  return (
    <div className="alarm-shell alarm-landing">
      <header className="alarm-topbar">
        <div className="alarm-brand"><span className="alarm-logo"><Shield size={24} /></span><span>TRB Alarm / SafeBase Panel</span></div>
        <div className="alarm-actions">
          <button className="alarm-btn ghost" onClick={onSignup}><UserCog size={18} /> Create Account</button>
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
            <button className="alarm-btn ghost" onClick={onSignup}><UserCog size={18} /> Create Account</button>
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
            <div className="alarm-connected-strip">
              {smartHomeTiles.slice(0, 4).map(([label, value, Icon]) => (
                <div className="alarm-smart-tile" key={label}>
                  <Icon size={18} />
                  <strong>{label}</strong>
                  <span>{value}</span>
                </div>
              ))}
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

function Login({ onDemo, onSignup, onAuthenticated }) {
  const [email, setEmail] = useState("jaxon@jaxonwestmusic.com");
  const [password, setPassword] = useState("");
  const [loginPasswordReady, setLoginPasswordReady] = useState(false);
  const [setupMode, setSetupMode] = useState(false);
  const [setupEmail, setSetupEmail] = useState("");
  const [setupName, setSetupName] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (!loginPasswordReady) {
        const { data } = await apiClient().post("/auth/password-setup-check", { email });
        if (data.setup_required) {
          setSetupMode(true);
          setSetupEmail(data.email || email);
          setSetupName(data.name || "");
          setError("");
          return;
        }
        setLoginPasswordReady(true);
        setError("Welcome back. Enter your password to login.");
        return;
      }
      const { data } = await apiClient().post("/auth/login", { email, password });
      onAuthenticated(data);
    } catch (err) {
      if (err?.response?.status === 409 && err?.response?.data?.code === "password_setup_required") {
        setSetupMode(true);
        setSetupEmail(err.response.data.email || email);
        setSetupName(err.response.data.name || "");
        setError("");
      } else {
        if (!loginPasswordReady && err?.response?.status === 404) {
          setLoginPasswordReady(true);
          setError("Enter your password to login.");
        } else {
          setError(err?.response?.data?.detail || err?.response?.data?.message || "Could not sign in to TRB Alarm.");
        }
      }
    } finally {
      setBusy(false);
    }
  }

  async function completeSetup(event) {
    event.preventDefault();
    setError("");
    if (newPassword.length < 10) {
      setError("New password must be at least 10 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("New passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      const { data } = await apiClient().post("/auth/complete-password-setup", {
        email: setupEmail || email,
        new_password: newPassword,
      });
      onAuthenticated(data);
    } catch (err) {
      setError(err?.response?.data?.detail || err?.response?.data?.message || "Could not set admin password.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="alarm-shell alarm-login">
      <form className="alarm-panel-card alarm-login-card" onSubmit={setupMode ? completeSetup : submit}>
        <div className="alarm-brand"><span className="alarm-logo"><Shield size={24} /></span><span>SafeBase Owner/Admin Login</span></div>
        <p className="alarm-muted">{setupMode ? `Welcome${setupName ? `, ${setupName}` : ""}. Set your new alarm admin password.` : loginPasswordReady ? "Enter your alarm admin password." : "Enter your alarm admin email to continue."}</p>
        {!setupMode ? (
          <>
            <div className="alarm-field"><label>Email</label><input value={email} onChange={(e) => { setEmail(e.target.value); setLoginPasswordReady(false); setPassword(""); setError(""); }} /></div>
            {loginPasswordReady && <div className="alarm-field"><label>Password</label><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} /></div>}
          </>
        ) : (
          <>
            <div className="alarm-field"><label>Email</label><input value={setupEmail || email} readOnly /></div>
            <div className="alarm-field"><label>New password</label><input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} /></div>
            <div className="alarm-field"><label>Confirm new password</label><input type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} /></div>
          </>
        )}
        {error && <div className="alarm-demo-banner">{error}</div>}
        <div className="alarm-actions">
          <button className="alarm-btn primary" disabled={busy} type="submit"><Lock size={18} /> {setupMode ? "Set password" : loginPasswordReady ? "Login" : "Continue"}</button>
          {!setupMode && <button className="alarm-btn ghost" type="button" disabled={busy} onClick={onDemo}><PanelTop size={18} /> Demo Login</button>}
          {!setupMode && <button className="alarm-btn ghost" type="button" disabled={busy} onClick={onSignup}><UserCog size={18} /> Create Account</button>}
          {setupMode && <button className="alarm-btn ghost" type="button" disabled={busy} onClick={() => { setSetupMode(false); setLoginPasswordReady(false); setNewPassword(""); setConfirmPassword(""); }}><X size={18} /> Back</button>}
        </div>
      </form>
    </div>
  );
}

function Signup({ onLogin, onAuthenticated }) {
  const [form, setForm] = useState({
    name: "",
    email: "",
    password: "",
    confirm_password: "",
    pin: "1234",
    panel_name: "SafeBase Panel",
    location_name: "My Home",
  });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const set = (key, value) => setForm((prev) => ({ ...prev, [key]: value }));

  async function submit(event) {
    event.preventDefault();
    setError("");
    if (!form.name.trim()) {
      setError("Name is required.");
      return;
    }
    if (form.password.length < 10) {
      setError("Password must be at least 10 characters.");
      return;
    }
    if (form.password !== form.confirm_password) {
      setError("Passwords do not match.");
      return;
    }
    if (!/^\d{4}$|^\d{6}$/.test(form.pin)) {
      setError("PIN must be 4 or 6 digits.");
      return;
    }
    setBusy(true);
    try {
      const { data } = await apiClient().post("/auth/signup", form);
      onAuthenticated(data);
    } catch (err) {
      setError(err?.response?.data?.detail || err?.response?.data?.message || "Could not create alarm account.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="alarm-shell alarm-login">
      <form className="alarm-panel-card alarm-login-card" onSubmit={submit}>
        <div className="alarm-brand"><span className="alarm-logo"><Shield size={24} /></span><span>Create SafeBase Account</span></div>
        <p className="alarm-muted">Create a separate TRB Alarm account. This does not use Record Base music distribution accounts.</p>
        <div className="alarm-form-grid">
          <Field label="Name" value={form.name} set={(value) => set("name", value)} />
          <Field label="Email" value={form.email} set={(value) => set("email", value)} />
          <Field label="Password" type="password" value={form.password} set={(value) => set("password", value)} />
          <Field label="Confirm password" type="password" value={form.confirm_password} set={(value) => set("confirm_password", value)} />
          <Field label="Panel name" value={form.panel_name} set={(value) => set("panel_name", value)} />
          <Field label="Home/location" value={form.location_name} set={(value) => set("location_name", value)} />
          <Field label="User PIN" value={form.pin} set={(value) => set("pin", value.replace(/\D/g, "").slice(0, 6))} />
        </div>
        {error && <div className="alarm-demo-banner">{error}</div>}
        <div className="alarm-actions">
          <button className="alarm-btn primary" disabled={busy} type="submit"><UserCog size={18} /> Create Account</button>
          <button className="alarm-btn ghost" type="button" disabled={busy} onClick={onLogin}><Lock size={18} /> Back to Login</button>
        </div>
      </form>
    </div>
  );
}

function formatAlarmApiError(error) {
  const detail = error?.response?.data?.detail;
  if (!detail) return "Something went wrong.";
  if (typeof detail === "string") return detail;
  return detail.message || detail.code || "Something went wrong.";
}

function PinModal({ title, kind = "user", length = 4, allowPassword = false, onCancel, onSuccess, onLockout, audio }) {
  const [pin, setPin] = useState("");
  const [passwordMode, setPasswordMode] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const targetLength = Number(length) === 6 ? 6 : 4;

  async function submitCode(code) {
    try {
      await apiClient().post("/pin/verify", { pin: code, kind });
      onSuccess(code);
    } catch (err) {
      audio?.tone("warning", 0.2);
      setError(formatAlarmApiError(err));
      setPin("");
      setPassword("");
      if (err?.response?.data?.detail?.alarm_triggered) {
        onLockout?.();
      }
    }
  }

  async function press(value) {
    audio?.tone("keypad", 0.08);
    const next = `${pin}${value}`.slice(0, targetLength);
    setPin(next);
    setError("");
    if (next.length === targetLength) {
      await submitCode(next);
    }
  }

  return (
    <div className="alarm-modal-backdrop">
      <div className="alarm-modal">
        <h2>{title}</h2>
        <p className="alarm-muted">
          {passwordMode
            ? "Enter an alarm admin password. Admin passwords can disarm the system."
            : `Enter the ${targetLength}-digit ${kind === "maintenance" ? "maintenance" : kind === "admin" ? "admin" : "user"} PIN.`}
        </p>
        {passwordMode ? (
          <div className="alarm-field">
            <label>Admin password</label>
            <input autoFocus type="password" value={password} onChange={(e) => setPassword(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") submitCode(password); }} />
          </div>
        ) : (
          <div className="alarm-pin-dots">{Array.from({ length: targetLength }).map((_, i) => <span key={i} className={i < pin.length ? "filled" : ""} />)}</div>
        )}
        {error && <div className="alarm-demo-banner">{error}</div>}
        {!passwordMode && (
          <div className="alarm-keypad">
            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => <button type="button" className="alarm-btn" key={n} onClick={() => press(n)}>{n}</button>)}
            <button type="button" className="alarm-btn ghost" onClick={() => setPin("")}>Clear</button>
            <button type="button" className="alarm-btn" onClick={() => press(0)}>0</button>
            <button type="button" className="alarm-btn ghost" onClick={onCancel}>Cancel</button>
          </div>
        )}
        <div className="alarm-actions" style={{ marginTop: 12 }}>
          {allowPassword && <button type="button" className="alarm-btn ghost" onClick={() => { setPasswordMode(!passwordMode); setError(""); }}>{passwordMode ? "Use PIN" : "Use admin password"}</button>}
          {passwordMode && <button type="button" className="alarm-btn primary" onClick={() => submitCode(password)}>Submit password</button>}
          {passwordMode && <button type="button" className="alarm-btn ghost" onClick={onCancel}>Cancel</button>}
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
      <span className="alarm-hold-icon"><Icon size={34} /></span>
      <strong>{label}</strong>
      <small>Hold 3s</small>
      <span className="alarm-hold-bar" />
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
    ["Test alarm sounds", <div className="alarm-actions"><button className="alarm-btn" onClick={() => audio.previewAlarm("security")}>Security siren</button><button className="alarm-btn" onClick={() => audio.previewAlarm("fire")}>Fire tone</button><button className="alarm-btn" onClick={() => audio.tone("warning", .2)}>Warning chirp</button></div>],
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
  return (
    <div className="alarm-field">
      <label>{label}</label>
      <select value={value} onChange={(e) => set(e.target.value)}>
        {options.map((option) => {
          const optionValue = typeof option === "object" ? option.value : option;
          const optionLabel = typeof option === "object" ? option.label : option;
          return <option key={optionValue || "blank"} value={optionValue}>{optionLabel || "Select..."}</option>;
        })}
      </select>
    </div>
  );
}

function DashboardApp({ initialState, onLogout }) {
  const [state, setState] = useState(initialState);
  const [tab, setTabState] = useState(() => getAlarmInitialTab(initialState?.user));
  const [pinAction, setPinAction] = useState(null);
  const [filter, setFilter] = useState("all");
  const [deviceFilter, setDeviceFilter] = useState("all");
  const [forms, setForms] = useState({});
  const [now, setNow] = useState(new Date());
  const [maintenanceUnlocked, setMaintenanceUnlocked] = useState(false);
  const didInitialRoleRedirect = useRef(false);
  const tabletMode = useTabletPanelMode();

  const settings = state?.settings || {};
  const panel = state?.panel || {};
  const status = panel.status || "disarmed";
  const currentRole = state?.user?.role || "family";
  const isSuperAdmin = currentRole === "super_admin";

  const setTab = useCallback((nextTab) => {
    const resolvedTab = currentRole === "super_admin" && ["panel", "emergency"].includes(nextTab) ? "operator" : nextTab;
    setTabState(resolvedTab);
    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", alarmPathForTab(resolvedTab));
    }
  }, [currentRole]);

  useEffect(() => {
    if (didInitialRoleRedirect.current || state?.user?.role !== "super_admin") return;
    const expectedTab = getAlarmInitialTab(state?.user);
    if (expectedTab === "operator" && getAlarmRouteTab() !== "operator") {
      didInitialRoleRedirect.current = true;
      setTab(expectedTab);
    }
  }, [state?.user, setTab]);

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

  const requestMaintenanceUnlock = useCallback(() => {
    setPinAction({
      title: "Enter maintenance PIN",
      kind: "maintenance",
      onSuccess: () => {
        setMaintenanceUnlocked(true);
        setPinAction(null);
      },
    });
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
    audio.speak(`${title}. ${message}`, { interrupt: true, rate: 0.88 });
  }, [audio, updateState]);

  const completeArming = useCallback((targetStatus) => {
    const target = targetStatus === "armed_away" ? "armed_away" : "armed_stay";
    audio.tone("keypad", 0.14);
    updateState({
      status: target,
      target_status: null,
      countdown_type: null,
      countdown_seconds: 0,
      active_alert: null,
      muted: false,
      event: {
        type: target,
        title: `System ${STATUS_LABELS[target]}`,
        message: `${STATUS_LABELS[target]} is now active.`,
        severity: "info",
        category: "security",
        status: "resolved",
      },
    });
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
        audio.countdownBeep(seconds, prev.panel.status === "entry_delay" ? "entry" : "exit");
        if (prev.panel.status === "entry_delay" && [20, 10, 5].includes(seconds)) {
          audio.speak(`Disarm system now. ${seconds} seconds remaining.`, { rate: 0.95 });
        }
        if (seconds === 0) {
          window.clearInterval(interval);
          if (prev.panel.status === "exit_delay") {
            const target = prev.panel.target_status || "armed_stay";
            completeArming(target);
          } else {
            const sourceName = prev.panel.active_alert?.device_name || "Entry sensor";
            const sourceStatus = describeDeviceTrigger(prev.panel.active_alert?.device_status || "Open");
            triggerAlert(
              "alarm_triggered",
              `Alarm sounding from ${sourceName}`,
              `${sourceName} ${sourceStatus}. Entry delay expired and the security alarm is sounding.`,
              { id: prev.panel.active_alert?.device_id, name: sourceName },
            );
          }
        }
        return next;
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [audio, completeArming, status, triggerAlert]);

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
        event: { type: "exit_delay_started", title: `Exit delay started for ${STATUS_LABELS[target]}`, message: "System is arming and will become active when the exit delay ends.", severity: "info", category: "security", status: "resolved" },
    });
    setPinAction(null);
  }

  function disarm() {
    setPinAction({ title: "Enter PIN or admin password to disarm", kind: "disarm", allowPassword: true, onSuccess: () => {
      audio.stopLoop();
      audio.unmute();
      updateState({
        status: "disarmed",
        target_status: null,
        countdown_type: null,
        countdown_seconds: 0,
        active_alert: null,
        muted: false,
        event: { type: "disarmed", title: "System disarmed", message: "Alarm system is now disarmed.", severity: "info", category: "security", status: "resolved" },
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
      const triggerDescription = describeDeviceTrigger(nextStatus);
      audio.speak(`Disarm system now. ${device.name} ${triggerDescription}.`, { interrupt: true, rate: 0.9 });
      updateState({
        status: "entry_delay",
        countdown_type: "entry",
        countdown_seconds: Number(settings.entry_delay_seconds || 30),
        active_alert: {
          title: `Entry delay started by ${device.name}`,
          message: `${device.name} ${triggerDescription}. DISARM SYSTEM NOW.`,
          device_id: device.id,
          device_name: device.name,
          device_status: nextStatus,
          disclaimer: DISCLAIMER,
        },
        event: {
          type: "entry_delay_started",
          title: `Entry delay started by ${device.name}`,
          message: `${device.name} ${triggerDescription}. DISARM SYSTEM NOW.`,
          device_id: device.id,
          device_name: device.name,
          severity: "warning",
          category: "security",
          status: "active",
        },
      });
    }
  }

  async function updateDevice(device, update) {
    const { data } = await apiClient().put(`/devices/${device.id}`, { ...update, maintenance_pin: maintenanceUnlocked ? "2203" : undefined });
    setState(data);
    if (update.status) handleDeviceLogic(device, update.status);
  }

  async function createDevice() {
    const form = forms.device || {};
    const { data } = await apiClient().post("/devices", { name: form.name || "Custom Demo Device", type: form.type || "Custom", room: form.room || "Unassigned", status: "Normal", maintenance_pin: maintenanceUnlocked ? "2203" : undefined });
    setState((prev) => ({ ...prev, devices: [...(prev.devices || []), data] }));
    setForms({ ...forms, device: {} });
    refresh();
  }

  async function createCamera() {
    const form = forms.camera || {};
    const { data } = await apiClient().post("/devices", {
      name: form.name || "New Demo Camera",
      type: "Camera",
      room: form.room || "Exterior",
      status: "Online",
      maintenance_pin: maintenanceUnlocked ? "2203" : undefined,
    });
    setState((prev) => ({ ...prev, devices: [...(prev.devices || []), data] }));
    setForms({ ...forms, camera: {} });
    refresh();
  }

  async function deleteDevice(device) {
    const { data } = await apiClient().delete(`/devices/${device.id}`, { params: { maintenance_pin: maintenanceUnlocked ? "2203" : undefined } });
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

  async function sendAlarmMessage(payload) {
    const { data } = await apiClient().post("/messages", payload);
    setState((prev) => ({ ...prev, messages: [data, ...(prev.messages || [])] }));
    return data;
  }

  async function startTalkSession(payload) {
    const { data } = await apiClient().post("/talk-sessions", payload);
    setState((prev) => ({ ...prev, messages: [data, ...(prev.messages || [])] }));
    return data;
  }

  async function logout() {
    await apiClient().post("/auth/logout");
    onLogout();
  }

  const visibleEvents = (state.events || []).filter((event) => filter === "all" || (filter === "critical" ? event.severity === "critical" : eventCategory(event) === filter));
  const deviceTypes = ["all", ...Array.from(new Set((state.devices || []).map((device) => device.type)))];
  const visibleDevices = (state.devices || []).filter((device) => deviceFilter === "all" || device.type === deviceFilter);
  const editableSettings = forms.settings || settings;
  const visibleNavItems = getVisibleAlarmNavItems(currentRole);

  const utilityTabs = new Set(["devices", "admin", "settings", "health", "commercial", "operator"]);

  return (
    <div className={`alarm-shell alarm-app ${utilityTabs.has(tab) ? "alarm-app-light" : ""} ${tabletMode ? "alarm-tablet-mode" : ""} ${tab === "panel" ? "alarm-panel-tab" : ""}`} onPointerDown={audio.init}>
      <aside className="alarm-sidebar">
        <div className="alarm-brand"><span className="alarm-logo"><Shield size={22} /></span><span>SafeBase</span></div>
        <div className="alarm-demo-banner">No emergency dispatch is connected. Licensed monitoring integration is required for dispatch.</div>
        <nav className="alarm-nav">{visibleNavItems.map(([key, label, Icon]) => <button key={key} className={`alarm-btn ghost ${tab === key ? "active" : ""}`} onClick={() => setTab(key)}><Icon size={17} /> {label}</button>)}</nav>
        <button className="alarm-btn ghost" onClick={logout}><LogOut size={17} /> Logout</button>
      </aside>
      <main className="alarm-main">
        {!isSuperAdmin && tab === "panel" && <PanelView panel={panel} settings={settings} now={now} requestArm={requestArm} completeArming={completeArming} disarm={disarm} setTab={setTab} audio={audio} tabletMode={tabletMode} />}
        {tab === "operator" && <OperatorDashboard state={state} forms={forms} setForms={setForms} sendAlarmMessage={sendAlarmMessage} startTalkSession={startTalkSession} setTab={setTab} />}
        {tab === "devices" && <DevicesView devices={visibleDevices} deviceTypes={deviceTypes} filter={deviceFilter} setFilter={setDeviceFilter} updateDevice={updateDevice} deleteDevice={deleteDevice} forms={forms} setForms={setForms} createDevice={createDevice} maintenanceUnlocked={maintenanceUnlocked} requestMaintenanceUnlock={requestMaintenanceUnlock} setTab={setTab} currentRole={currentRole} />}
        {tab === "cameras" && <CamerasView devices={state.devices || []} addLocalEvent={addLocalEvent} forms={forms} setForms={setForms} createCamera={createCamera} maintenanceUnlocked={maintenanceUnlocked} requestMaintenanceUnlock={requestMaintenanceUnlock} currentRole={currentRole} />}
        {tab === "alerts" && <AlertsView events={visibleEvents} filter={filter} setFilter={setFilter} />}
        {!isSuperAdmin && tab === "emergency" && <EmergencyView triggerAlert={triggerAlert} disarm={disarm} contacts={state.contacts || []} />}
        {tab === "contacts" && <ContactsView contacts={state.contacts || []} forms={forms} setForms={setForms} addContact={addContact} />}
        {tab === "health" && <HealthView devices={state.devices || []} settings={settings} />}
        {tab === "commercial" && <CommercialView settings={editableSettings} setSettings={(next) => setForms({ ...forms, settings: next })} saveSettings={saveSettings} events={state.events || []} />}
        {tab === "settings" && <SettingsView settings={editableSettings} setSettings={(next) => setForms({ ...forms, settings: next })} saveSettings={() => setPinAction({ title: "Enter admin PIN to save settings", kind: "admin", onSuccess: () => { setPinAction(null); saveSettings(); } })} audio={audio} />}
        {tab === "admin" && <AdminView users={state.users || []} forms={forms} setForms={setForms} addUser={addUser} toggleUser={toggleUser} setTab={setTab} />}
      </main>
      {!isSuperAdmin && <TabletDock setTab={setTab} audio={audio} />}
      {!isSuperAdmin && CRITICAL_STATUSES.has(status) && <AlertScreen panel={panel} disarm={disarm} mute={() => { audio.mute(); updateState({ muted: true, event: { type: "sound_muted", title: "Alert sound muted", severity: "warning", category: "sound", status: "resolved" } }); }} />}
      {pinAction && <PinModal title={pinAction.title} kind={pinAction.kind} length={pinAction.kind === "maintenance" ? 4 : settings.pin_length} allowPassword={pinAction.allowPassword} onCancel={() => setPinAction(null)} onSuccess={pinAction.onSuccess} onLockout={refresh} audio={audio} />}
    </div>
  );
}

function TabletDock({ setTab, audio }) {
  const tap = (nextTab) => {
    audio?.tone("keypad", 0.08);
    setTab(nextTab);
  };
  return (
    <div className="alarm-tablet-dock" aria-label="Tablet quick controls">
      <button type="button" onClick={() => tap("panel")} aria-label="Close to panel"><X size={22} /></button>
      <button type="button" onClick={() => tap("cameras")} aria-label="Open cameras"><Camera size={22} /></button>
      <button type="button" onClick={() => tap("devices")} aria-label="Add or manage devices"><Plus size={28} /></button>
      <button type="button" onClick={() => tap("settings")} aria-label="More settings"><MoreHorizontal size={26} /></button>
    </div>
  );
}

function OperatorDashboard({ state, forms, setForms, sendAlarmMessage, startTalkSession, setTab }) {
  const [recording, setRecording] = useState(null);
  const [talkActive, setTalkActive] = useState(false);
  const recorderRef = useRef(null);
  const chunksRef = useRef([]);
  const panel = state.panel || {};
  const events = state.events || [];
  const contacts = state.contacts || [];
  const users = state.users || [];
  const messages = state.messages || [];
  const cameras = (state.devices || []).filter((device) => String(device.type || "").toLowerCase().includes("camera"));
  const activeAlarms = events.filter((event) => CRITICAL_STATUSES.has(event.type) && event.status !== "resolved").slice(0, 8);
  const signedUpUsers = users.filter((user) => user.role !== "super_admin");
  const visibleSignedUpUsers = signedUpUsers.slice(0, 8);
  const operator = forms.operator || {};
  const canActivateTalk = state.user?.role === "super_admin";
  const userOptions = [
    { value: "", label: "Select panel user" },
    ...users.map((user) => ({
      value: user.id,
      label: `${user.name || "Unnamed user"}${user.email ? ` - ${user.email}` : ""}${user.panel_name ? ` (${user.panel_name})` : ""}`,
    })),
  ];
  const cameraOptions = [
    { value: "", label: "Select camera" },
    ...cameras.map((camera) => ({
      value: camera.id,
      label: `${camera.name || "Camera"}${camera.room ? ` - ${camera.room}` : ""}`,
    })),
  ];

  async function sendText(direction = "from_operator") {
    const body = operator.message || "";
    if (!body.trim()) return;
    await sendAlarmMessage({
      subject: direction === "from_operator" ? "Operator message" : "Panel reply",
      body,
      channel: "text",
      direction,
      target_user_id: operator.target_user_id || undefined,
      contact_id: operator.contact_id || undefined,
    });
    setForms({ ...forms, operator: { ...operator, message: "" } });
  }

  async function startRecording() {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      window.alert("Voice recording requires a browser with MediaRecorder support.");
      return;
    }
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    chunksRef.current = [];
    const recorder = new MediaRecorder(stream);
    recorderRef.current = recorder;
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunksRef.current.push(event.data);
    };
    recorder.onstop = async () => {
      const blob = new Blob(chunksRef.current, { type: recorder.mimeType || "audio/webm" });
      const reader = new FileReader();
      reader.onloadend = async () => {
        await sendAlarmMessage({
          subject: "Operator voice message",
          body: operator.voice_note || "Voice message from alarm operator.",
          channel: "voice",
          direction: "from_operator",
          target_user_id: operator.target_user_id || undefined,
          audio_data_url: reader.result,
          duration_seconds: recording ? Math.max(1, Math.round((Date.now() - recording.startedAt) / 1000)) : undefined,
        });
        setForms({ ...forms, operator: { ...operator, voice_note: "" } });
      };
      reader.readAsDataURL(blob);
      stream.getTracks().forEach((track) => track.stop());
      setRecording(null);
    };
    recorder.start();
    setRecording({ startedAt: Date.now() });
  }

  function stopRecording() {
    recorderRef.current?.stop();
  }

  async function beginTalk() {
    if (!canActivateTalk) {
      window.alert("Only the alarm company super admin can activate two-way talk.");
      return;
    }
    if (navigator.mediaDevices?.getUserMedia) {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((track) => track.stop());
    }
    await startTalkSession({
      camera_id: operator.camera_id || cameras[0]?.id,
      contact_id: operator.contact_id || undefined,
      note: operator.talk_note || "Operator opened a two-way talk channel.",
      mode: "two_way",
      status: "active",
    });
    setTalkActive(true);
  }

  return (
    <section className="alarm-operator-screen">
      <div className="alarm-section-title">
        <div>
          <h2>Alarm Monitoring</h2>
          <p className="alarm-muted">Operator-only view for alarms, contacts, messages, voice notes, and two-way talk.</p>
        </div>
        <button className="alarm-btn ghost" onClick={() => setTab("admin")}><UserCog size={16} /> User access</button>
      </div>
      <div className="alarm-operator-grid">
        <div className="alarm-panel-card alarm-light-card alarm-operator-hero">
          <span className={`alarm-status-chip ${CRITICAL_STATUSES.has(panel.status) ? "offline" : "online"}`}>{STATUS_LABELS[panel.status] || panel.status}</span>
          <h3>{panel.panel_name}</h3>
          <p>{panel.location_name}</p>
          <div className="alarm-operator-stats">
            <button type="button" onClick={() => setTab("alerts")}>
              <strong>{activeAlarms.length}</strong>
              <span>Active alarms</span>
            </button>
            <button type="button" onClick={() => setTab("admin")}>
              <strong>{signedUpUsers.length}</strong>
              <span>Users</span>
            </button>
            <button type="button" onClick={() => setTab("devices")}>
              <strong>{cameras.length}</strong>
              <span>Cameras</span>
            </button>
          </div>
        </div>
        <div className="alarm-panel-card alarm-light-card">
          <h3>Active alarm queue</h3>
          <div className="alarm-mini-list">
            {activeAlarms.length ? activeAlarms.map((event) => (
              <button className="alarm-mini-row" key={event.id} onClick={() => setTab("alerts")}>
                <AlertTriangle size={16} />
                <span>
                  <strong>{event.title}</strong>
                  <small>{event.panel_name || "SafeBase Panel"} - {event.location_name || "Unknown location"} - {formatDate(event.created_at)}</small>
                </span>
              </button>
            )) : <p className="alarm-muted">No active alarms right now.</p>}
          </div>
        </div>
        <div className="alarm-panel-card alarm-light-card alarm-message-console">
          <div className="alarm-section-title compact">
            <div>
              <h3>Communications</h3>
              <p className="alarm-muted">Send messages, voice notes, or start two-way talk when needed.</p>
            </div>
          </div>
          <div className="alarm-form-grid">
            <SelectField label="Panel user" value={operator.target_user_id || ""} options={userOptions} set={(v) => setForms({ ...forms, operator: { ...operator, target_user_id: v } })} />
            <SelectField label="Camera" value={operator.camera_id || ""} options={cameraOptions} set={(v) => setForms({ ...forms, operator: { ...operator, camera_id: v } })} />
          </div>
          <Field label="Message" value={operator.message || ""} set={(v) => setForms({ ...forms, operator: { ...operator, message: v } })} />
          <div className="alarm-actions">
            <button className="alarm-btn primary" onClick={() => sendText("from_operator")}><Send size={16} /> Send to panel</button>
            <button className="alarm-btn ghost" onClick={() => sendText("from_panel_user")}><MessageSquare size={16} /> Simulate reply</button>
          </div>
          <div className="alarm-voice-box">
            <Field label="Voice note caption" value={operator.voice_note || ""} set={(v) => setForms({ ...forms, operator: { ...operator, voice_note: v } })} />
            <button className={`alarm-btn ${recording ? "danger" : "warning"}`} onClick={recording ? stopRecording : startRecording}><Mic size={16} /> {recording ? "Stop and send voice" : "Record voice message"}</button>
          </div>
          <div className="alarm-talk-box">
            <Field label="Talk note" value={operator.talk_note || ""} set={(v) => setForms({ ...forms, operator: { ...operator, talk_note: v } })} />
            <button className={`alarm-btn ${talkActive ? "safe" : "primary"}`} disabled={!canActivateTalk} onClick={beginTalk}><PhoneCall size={16} /> {talkActive ? "Talk channel active" : "Start two-way talk"}</button>
            {!canActivateTalk && <p className="alarm-muted">Only the alarm company super admin can activate live two-way talk.</p>}
          </div>
        </div>
        <div className="alarm-panel-card alarm-light-card alarm-thread-card">
          <h3>Recent messages</h3>
          <div className="alarm-message-thread">
            {messages.length ? messages.map((message) => (
              <div className={`alarm-message-bubble ${message.direction}`} key={message.id}>
                <strong>{message.subject || message.channel}</strong>
                <p>{message.body || "No text body."}</p>
                {message.audio_data_url && <audio controls src={message.audio_data_url} />}
                <small>{message.from_user_name || "Alarm system"} - {formatDate(message.created_at)}</small>
              </div>
            )) : <p className="alarm-muted">No operator messages yet.</p>}
          </div>
        </div>
        <div className="alarm-panel-card alarm-light-card alarm-contact-strip">
          <h3>Signed-up users</h3>
          <div className="alarm-mini-list">
            {visibleSignedUpUsers.length ? visibleSignedUpUsers.map((user) => (
              <button className="alarm-mini-row" key={user.id} onClick={() => setForms({ ...forms, operator: { ...operator, target_user_id: user.id } })}>
                <Users size={16} />
                <span>
                  <strong>{user.name || "Unnamed user"}</strong>
                  <small>{user.email || "No email"} - {user.panel_name || "No panel"} - {STATUS_LABELS[user.panel_status] || user.panel_status || "Unknown"}</small>
                </span>
              </button>
            )) : <p className="alarm-muted">No signed-up users yet.</p>}
          </div>
        </div>
      </div>
    </section>
  );
}

function PanelView({ panel, settings, now, requestArm, completeArming, disarm, setTab, audio, tabletMode = false }) {
  const status = panel.status || "disarmed";
  const isDelay = DELAY_STATUSES.has(status);
  const displayStatusLabel = (STATUS_LABELS[status] || status).toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase());
  const countdownSeconds = Math.max(0, Number(panel.countdown_seconds || 0));
  const countdownTotal = getDelayTotalSeconds(status, settings);
  const countdownProgress = countdownTotal > 0 ? Math.max(0, Math.min(100, (countdownSeconds / countdownTotal) * 100)) : 0;
  const countdownCaption = status === "entry_delay"
    ? "DISARM SYSTEM NOW"
    : `Exit now. Arming ${STATUS_LABELS[panel.target_status] || "system"} when the timer reaches zero.`;
  const tabletStatusMessage = status === "entry_delay"
    ? "DISARM SYSTEM NOW"
    : status === "disarmed"
      ? "Everything looks good. Your home is ready to arm."
      : "Panel is monitoring your home.";
  return (
    <div className={`alarm-dashboard alarm-dashboard-tablet ${tabletMode ? "alarm-dashboard-device" : ""}`}>
      <div className="alarm-header">
        <div><p className="alarm-kicker">{panel.location_name || "Demo Home"}</p><h1>{panel.panel_name || "SafeBase Panel"}</h1></div>
        <div className="alarm-panel-card alarm-time-card"><strong>{now.toLocaleDateString([], { month: "short", day: "numeric" })} {now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })} |</strong><p className="alarm-muted">☼ 84°</p></div>
      </div>
      <section className="alarm-state">
        <div className={`alarm-status-panel ${statusClass(status)}`}>
          <div className="alarm-tablet-ambient">
            <span><Wifi size={18} /></span>
            <span><Volume2 size={18} /></span>
            <span><ShieldCheck size={18} /></span>
          </div>
          <span className="alarm-muted">System status</span>
          <p className="alarm-tablet-ready-text">{tabletStatusMessage}</p>
          <div className="alarm-status-text">{displayStatusLabel}</div>
          {!isDelay && <div className="alarm-tablet-status-orb">{status === "disarmed" ? <XCircle size={48} /> : <ShieldCheck size={48} />}</div>}
          {isDelay && (
            <div className={`alarm-countdown ${countdownSeconds <= 10 ? "urgent" : ""}`}>
              <div className="alarm-countdown-readout">
                <strong>{countdownSeconds}</strong>
                <span>seconds</span>
              </div>
              <div className="alarm-countdown-track">
                <span style={{ width: `${countdownProgress}%` }} />
              </div>
              <p>{countdownCaption}</p>
            </div>
          )}
          {panel.active_alert?.message && <p>{panel.active_alert.message}</p>}
        </div>
        <div className="alarm-panel-card">
          <h3>Controls</h3>
          <div className="alarm-control-grid">
            <button className="alarm-btn primary" onClick={() => requestArm("armed_stay")}><Home size={20} /> Arm Stay</button>
            <button className="alarm-btn primary" onClick={() => requestArm("armed_away")}><Shield size={20} /> Arm Away</button>
            {status === "exit_delay" && (
              <button className="alarm-btn warning" onClick={() => completeArming(panel.target_status || "armed_stay")}><ShieldCheck size={20} /> Arm Now</button>
            )}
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
      <section className="alarm-panel-card">
        <div className="alarm-section-title">
          <div>
            <h2>Connected Smart Home</h2>
            <p className="alarm-muted">Smart-hub style controls for locks, garage, climate, cameras, deterrence, and backup connectivity.</p>
          </div>
          <span className="alarm-pill"><Wifi size={14} /> Wi-Fi + cellular placeholder</span>
        </div>
        <div className="alarm-connected-strip">
          {smartHomeTiles.map(([label, value, Icon]) => (
            <button className="alarm-smart-tile" key={label} type="button" onClick={() => audio.tone("keypad", .08)}>
              <Icon size={20} />
              <strong>{label}</strong>
              <span>{value}</span>
            </button>
          ))}
        </div>
      </section>
      <div className="alarm-feature-grid">
        <div className="alarm-panel-card"><h3>Entry delay</h3><p>{settings.entry_delay_seconds || 30} seconds</p></div>
        <div className="alarm-panel-card"><h3>Exit delay</h3><p>{settings.exit_delay_seconds || 45} seconds</p></div>
        <div className="alarm-panel-card"><h3>Deterrence mode</h3><p>Light and sound deterrence placeholder for perimeter events.</p></div>
        <div className="alarm-panel-card"><h3>Live help placeholder</h3><p className="alarm-muted">Future monitoring/two-way talk integration. {DISCLAIMER}</p></div>
      </div>
    </div>
  );
}

function MaintenanceNotice({ unlocked, onUnlock, currentRole }) {
  if (unlocked) {
    return <div className="alarm-maintenance-banner unlocked"><CheckCircle2 size={18} /> Maintenance access unlocked. You can add or edit cameras, sensors, and devices.</div>;
  }
  const canIssueCode = currentRole === "super_admin";
  return (
    <div className="alarm-maintenance-banner">
      <Lock size={18} />
      Maintenance controls are locked. {canIssueCode ? "Issue the maintenance code only to approved technicians." : "Ask the alarm company super admin for the maintenance code."}
      <button className="alarm-btn warning" onClick={onUnlock}>Unlock Maintenance</button>
    </div>
  );
}

function SettingsShell({ active, title, children, aside, setTab }) {
  return (
    <section className="alarm-settings-screen">
      <aside className="alarm-settings-menu">
        <p>SMART HOME SETTINGS</p>
        {settingsMenuItems.map(([key, label, Icon]) => (
          <button key={key} className={active === key ? "active" : ""} type="button" onClick={() => setTab?.(key)}>
            <Icon size={20} />
            <span>{label}</span>
          </button>
        ))}
      </aside>
      <div className="alarm-settings-content">
        <div className="alarm-settings-title">
          <span>&lt; Back</span>
          <h2>{title}</h2>
        </div>
        {children}
      </div>
      {aside && <aside className="alarm-settings-aside">{aside}</aside>}
    </section>
  );
}

function DevicesView({ devices, deviceTypes, filter, setFilter, updateDevice, deleteDevice, forms, setForms, createDevice, maintenanceUnlocked, requestMaintenanceUnlock, setTab, currentRole }) {
  const statusOptions = ["Closed", "Open", "Clear", "Motion", "Online", "Offline", "Locked", "Unlocked", "Smoke Detected", "CO Detected", "Leaking", "Normal", "Low Battery"];
  return (
    <SettingsShell active="devices" title="Devices" setTab={setTab} aside={<SelectField label="Filter" value={filter} options={deviceTypes} set={setFilter} />}>
      <MaintenanceNotice unlocked={maintenanceUnlocked} onUnlock={requestMaintenanceUnlock} currentRole={currentRole} />
      <div className="alarm-hub-list">
        <button className="alarm-hub-row alarm-hub-add" onClick={() => maintenanceUnlocked ? createDevice() : requestMaintenanceUnlock()}>
          <Plus size={20} />
          <strong>Add new device</strong>
          <span>Maintenance PIN required</span>
        </button>
        {devices.map((device) => <div className="alarm-hub-row device-row" key={device.id}>
          <Radio size={20} />
          <div>
            <strong>{device.name}</strong>
            <span>{device.type} - {device.room} - {device.status}</span>
          </div>
          <div className="alarm-row-status"><span>{device.online ? "Online" : "Offline"}</span><span>{device.battery}</span><span>{device.signal}</span></div>
          <div className="alarm-row-edit">
            <SelectField label="Status" value={device.status} options={statusOptions} set={(v) => maintenanceUnlocked ? updateDevice(device, { status: v }) : requestMaintenanceUnlock()} />
            <Field label="Room" value={device.room} set={(v) => maintenanceUnlocked ? updateDevice(device, { room: v }) : requestMaintenanceUnlock()} />
          </div>
          {device.custom && <button className="alarm-icon-btn danger" onClick={() => maintenanceUnlocked ? deleteDevice(device) : requestMaintenanceUnlock()} aria-label={`Delete ${device.name}`}><Trash2 size={16} /></button>}
        </div>)}
      </div>
      <div className="alarm-panel-card alarm-light-card" style={{ marginTop: 12 }}>
        <h3>Add custom demo device</h3>
        <div className="alarm-form-grid">
          <Field label="Name" value={forms.device?.name || ""} set={(v) => setForms({ ...forms, device: { ...(forms.device || {}), name: v } })} />
          <Field label="Type" value={forms.device?.type || ""} set={(v) => setForms({ ...forms, device: { ...(forms.device || {}), type: v } })} />
          <Field label="Room" value={forms.device?.room || ""} set={(v) => setForms({ ...forms, device: { ...(forms.device || {}), room: v } })} />
        </div>
        <button className="alarm-btn primary" onClick={() => maintenanceUnlocked ? createDevice() : requestMaintenanceUnlock()}><Plus size={16} /> Add device</button>
      </div>
    </SettingsShell>
  );
}

function CamerasView({ devices, addLocalEvent, forms, setForms, createCamera, maintenanceUnlocked, requestMaintenanceUnlock, currentRole }) {
  const cameras = devices.filter((device) => String(device.type || "").toLowerCase().includes("camera"));
  return (
    <section className="alarm-camera-screen">
      <div className="alarm-section-title"><h2>View all events</h2><span className="alarm-pill">Camera previews are placeholders</span></div>
      <MaintenanceNotice unlocked={maintenanceUnlocked} onUnlock={requestMaintenanceUnlock} currentRole={currentRole} />
      <div className="alarm-camera-event-grid">
        {(cameras.length ? cameras : [{ id: "front", name: "Front Camera" }, { id: "driveway", name: "Driveway Camera" }]).map((camera) => (
          <div className="alarm-camera-event-card" key={camera.id}>
            <div className="alarm-camera-preview">
              <Camera size={54} />
              <span>Live preview placeholder</span>
              <em>Deter off</em>
            </div>
            <div className="alarm-camera-meta">
              <h3>{camera.name}</h3>
              <p>Image from {camera.updated_at ? formatDate(camera.updated_at) : "demo event history"}</p>
              <strong>EVENTS</strong>
            </div>
            <div className="alarm-actions">
              {["View", "Recordings placeholder", "Snapshot placeholder", "Motion Events placeholder", "Two-way talk placeholder", "Smart Deter demo"].map((label) => <button className="alarm-btn ghost" key={label} onClick={() => addLocalEvent("camera_placeholder", `${camera.name}: ${label}`, "info", "device")}>{label}</button>)}
            </div>
          </div>
        ))}
      </div>
      <div className="alarm-panel-card" style={{ marginTop: 12 }}>
        <h3>Add demo camera</h3>
        <div className="alarm-form-grid">
          <Field label="Camera name" value={forms.camera?.name || ""} set={(v) => setForms({ ...forms, camera: { ...(forms.camera || {}), name: v } })} />
          <Field label="Room/location" value={forms.camera?.room || ""} set={(v) => setForms({ ...forms, camera: { ...(forms.camera || {}), room: v } })} />
        </div>
        <button className="alarm-btn primary" onClick={() => maintenanceUnlocked ? createCamera() : requestMaintenanceUnlock()}><Plus size={16} /> Add camera</button>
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
    <section className="alarm-emergency-screen">
      <div className="alarm-section-title"><h2>Emergency</h2><button className="alarm-btn safe" onClick={disarm}>Cancel Alert / Disarm</button></div>
      <p className="alarm-emergency-hint">Press and hold for 3 seconds</p>
      <div className="alarm-demo-banner">{DISCLAIMER}</div>
      <div className="alarm-emergency-grid" style={{ marginTop: 12 }}>{map.map(([label, Icon, status, title, message]) => <HoldButton key={label} label={label} icon={Icon} tone={status} onConfirm={() => triggerAlert(status, title, message)} />)}</div>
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
  const alarmSoundTests = [["Security siren", "security"], ["Fire tone", "fire"], ["Panic tone", "panic"], ["Medical tone", "medical"], ["Emergency tone", "emergency"]];
  const shortSoundTests = [["Keypad beep", "keypad"], ["Warning chirp", "warning"]];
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
        <div className="alarm-actions">
          {alarmSoundTests.map(([label, tone]) => <button className="alarm-btn ghost" key={tone} onClick={() => audio.previewAlarm(tone)}>{label}</button>)}
          {shortSoundTests.map(([label, tone]) => <button className="alarm-btn ghost" key={tone} onClick={() => audio.tone(tone, .35)}>{label}</button>)}
        </div>
      </div>
      <div className="alarm-panel-card" style={{ marginTop: 12 }}>
        <h3>Home Assistant integration structure</h3>
        <p className="alarm-muted">Current test result is placeholder-only: future REST calls will use GET /api/states and alarm_control_panel service posts.</p>
        <button className="alarm-btn ghost" onClick={() => homeAssistant.testConnection().then((r) => window.alert(r.message))}>Test connection placeholder</button>
      </div>
    </section>
  );
}

function AdminView({ users, forms, setForms, addUser, toggleUser, setTab }) {
  return (
    <SettingsShell active="admin" title="Users" setTab={setTab}>
      <div className="alarm-hub-list">
        {users.map((user) => <div className="alarm-hub-row" key={user.id}>
          <Users size={20} />
          <div>
            <strong>{user.name}</strong>
            <span>{user.email} - {user.role}</span>
          </div>
          <span className={`alarm-status-chip ${user.active ? "online" : "offline"}`}>{user.active ? "Active" : "Inactive"}</span>
          <button className="alarm-icon-btn" onClick={() => toggleUser(user)} aria-label={user.active ? `Deactivate ${user.name}` : `Activate ${user.name}`}>
            {user.active ? <XCircle size={17} /> : <CheckCircle2 size={17} />}
          </button>
        </div>)}
      </div>
      <div className="alarm-panel-card alarm-light-card" style={{ marginTop: 12 }}>
        <h3>Add alarm user</h3>
        <p className="alarm-muted">Alarm-only account. This does not create or modify a Record Base music distribution login.</p>
        <div className="alarm-form-grid">
          <Field label="Name" value={forms.user?.name || ""} set={(v) => setForms({ ...forms, user: { ...(forms.user || {}), name: v } })} />
          <Field label="Email" value={forms.user?.email || ""} set={(v) => setForms({ ...forms, user: { ...(forms.user || {}), email: v } })} />
          <Field label="Temporary password" value={forms.user?.password || ""} set={(v) => setForms({ ...forms, user: { ...(forms.user || {}), password: v } })} />
          <Field label="PIN" value={forms.user?.pin || ""} set={(v) => setForms({ ...forms, user: { ...(forms.user || {}), pin: v } })} />
          <Field label="Admin PIN" value={forms.user?.admin_pin || ""} set={(v) => setForms({ ...forms, user: { ...(forms.user || {}), admin_pin: v.replace(/\D/g, "").slice(0, 6) } })} />
          <SelectField label="Role" value={forms.user?.role || "family"} options={["super_admin", "owner", "family", "installer_admin"]} set={(v) => setForms({ ...forms, user: { ...(forms.user || {}), role: v } })} />
        </div>
        <button className="alarm-btn primary" onClick={addUser}><Plus size={16} /> Add user</button>
      </div>
    </SettingsShell>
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
      setMode(window.location.pathname.includes("/signup") ? "signup" : window.location.pathname.includes("/login") ? "login" : "landing");
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function demoLogin() {
    const { data } = await apiClient().post("/auth/demo", {});
    setState(data);
    setMode("app");
    window.history.replaceState(null, "", alarmPathForTab(getAlarmInitialTab(data.user, "/alarm/panel")));
  }

  if (mode === "loading") return <div className="alarm-shell alarm-login"><div className="alarm-panel-card"><h2>Loading SafeBase Panel...</h2></div></div>;
  if (mode === "landing") return <Landing onDemo={demoLogin} onLogin={() => { setMode("login"); window.history.replaceState(null, "", "/alarm/login"); }} onSignup={() => { setMode("signup"); window.history.replaceState(null, "", "/alarm/signup"); }} />;
  if (mode === "login") return <Login onDemo={demoLogin} onSignup={() => { setMode("signup"); window.history.replaceState(null, "", "/alarm/signup"); }} onAuthenticated={(data) => { setState(data); setMode("app"); window.history.replaceState(null, "", alarmPathForTab(getAlarmInitialTab(data.user))); }} />;
  if (mode === "signup") return <Signup onLogin={() => { setMode("login"); window.history.replaceState(null, "", "/alarm/login"); }} onAuthenticated={(data) => { setState(data); setMode("app"); window.history.replaceState(null, "", alarmPathForTab(getAlarmInitialTab(data.user))); }} />;
  return <DashboardApp initialState={state} onLogout={() => { setState(null); setMode("landing"); window.history.replaceState(null, "", "/alarm"); }} />;
}
