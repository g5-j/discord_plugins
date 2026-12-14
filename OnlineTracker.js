// @description Notifies when selected Discord users become active
// @version 1.0.0
// @author ABOOD
// @permissions gateway

const settings = phoenix.settings.define({
  enabled: {
    type: "switch",
    title: "Enable monitoring",
    description: "Watch the selected user IDs while Discord is open.",
    default: true,
  },
  userIds: {
    type: "text",
    title: "User IDs",
    description: "Enter Discord user IDs separated by commas or spaces.",
    default: "",
  },
});

const ACTIVE_STATUSES = new Set(["online", "idle", "dnd"]);
const STORAGE_PREFIX = "online-tracker:active:";
const seenThisSession = new Set();

function getTrackedIds() {
  return String(settings.userIds || "")
    .split(/[\s,;]+/)
    .map((id) => id.trim())
    .filter((id) => /^\d{17,20}$/.test(id));
}

function getUserId(payload) {
  const raw = payload && (
    (payload.user && payload.user.id) ||
    payload.user_id ||
    payload.id
  );
  return typeof raw === "string" && /^\d{17,20}$/.test(raw) ? raw : null;
}

function getDisplayName(payload, id) {
  const user = payload && payload.user;
  if (user && typeof user.global_name === "string" && user.global_name.trim()) {
    return user.global_name.trim();
  }
  if (user && typeof user.username === "string" && user.username.trim()) {
    return "@" + user.username.trim();
  }
  return "User ID " + id;
}

function notifyOnline(payload, id) {
  const name = getDisplayName(payload, id);
  phoenix.ui.notify({
    title: "User is online",
    body: name + " is now active on Discord.",
    durationMs: 7000,
  });
}

function onPresenceUpdate(payload) {
  try {
    if (!settings.enabled) return;

    const id = getUserId(payload);
    if (!id || !getTrackedIds().includes(id)) return;

    const status = payload && typeof payload.status === "string"
      ? payload.status.toLowerCase()
      : "offline";
    const active = ACTIVE_STATUSES.has(status);
    const key = STORAGE_PREFIX + id;
    const previous = phoenix.storage.get(key);

    if (active && previous !== true && !seenThisSession.has(id)) {
      notifyOnline(payload, id);
      seenThisSession.add(id);
    }

    phoenix.storage.set(key, active);
    if (!active) seenThisSession.delete(id);
  } catch (error) {
    phoenix.log.error("[Online Tracker] Presence handler failed:", error);
  }
}

try {
  const presenceUpdate = phoenix.gateway["PRESENCE_UPDATE"];
  if (!presenceUpdate) {
    phoenix.log.warn(
      "[Online Tracker] PRESENCE_UPDATE is not available in this Discord build."
    );
  } else {
    phoenix.on(presenceUpdate, onPresenceUpdate);
    phoenix.log.info("[Online Tracker] Monitoring is ready.");
  }
} catch (error) {
  phoenix.log.error("[Online Tracker] Could not subscribe to presence updates:", error);
}
