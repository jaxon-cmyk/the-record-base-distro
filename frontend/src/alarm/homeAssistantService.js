// SafeBase Panel is demo-first. Replace these placeholders with Home Assistant
// REST calls when a real integration is licensed and configured.
// Future endpoints:
// GET /api/states
// POST /api/services/alarm_control_panel/alarm_arm_home
// POST /api/services/alarm_control_panel/alarm_arm_away
// POST /api/services/alarm_control_panel/alarm_disarm

export async function getStates() {
  return [];
}

export async function getAlarmState() {
  return "demo";
}

export async function armStay() {
  return { ok: true, mode: "demo_arm_home" };
}

export async function armAway() {
  return { ok: true, mode: "demo_arm_away" };
}

export async function disarm() {
  return { ok: true, mode: "demo_disarm" };
}

export async function getDevices() {
  return [];
}

export async function getCameras() {
  return [];
}

export async function getSmokeDetectors() {
  return [];
}

export async function getMotionSensors() {
  return [];
}

export async function getDoorSensors() {
  return [];
}

export async function testConnection() {
  return { ok: false, message: "Home Assistant connection is a placeholder in demo mode." };
}
