export const alarmEntities = {
  alarmPanel: "alarm_control_panel.home_alarm",
  sensors: [
    { id: "binary_sensor.front_door", name: "Front Door", type: "Intrusion", zone: "Entry" },
    { id: "binary_sensor.back_door", name: "Back Door", type: "Intrusion", zone: "Rear" },
    { id: "binary_sensor.bedroom_window", name: "Bedroom Window", type: "Intrusion", zone: "Bedroom" },
    { id: "binary_sensor.motion_sensor", name: "Motion Sensor", type: "Motion", zone: "Living Room" },
    { id: "binary_sensor.sos_button", name: "SOS Button", type: "Panic", zone: "Mobile" },
    { id: "binary_sensor.fire_alarm", name: "Fire Alarm", type: "Fire", zone: "Hallway" },
    { id: "binary_sensor.medical_alarm", name: "Medical Alarm", type: "Medical", zone: "Bedroom" },
    { id: "binary_sensor.panic_alarm", name: "Panic Alarm", type: "Panic", zone: "Entry" },
  ],
  health: [
    { id: "sensor.system_battery", name: "System Battery" },
    { id: "sensor.internet_status", name: "Internet Status" },
  ],
};

export const siteProfile = {
  name: "Home Site",
  address: "Private residence - address managed by account owner",
};
