// @description Notifies when selected Discord friends become active
// @version 1.1.0
// @author ABOOD
// @permissions gateway

const settings = phoenix.settings.define({
  enabled: {
    type: "switch",
    title: "Enable monitoring",
    description: "Watch selected friend IDs while Discord is open.",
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
  return new Set(
    String(settings.userIds || "")
      .split(/[\s,;]+/)
      .map((id) => id.trim())
      .filter((id) => /^\d{17,20}$/.test(id))
  );
}

function getDisplayName(user, id) {
  if (user && typeof user.global_name === "string" && user.global_name.trim()) {
    return user.global_name.trim();
  }
  if (user && typeof user.username === "string" && user.username.trim()) {
    return "@" + user.username.trim();
  }
  return "User ID " + id;
}

function setStatus(id, status, user) {
  if (!getTrackedIds().has(id)) return;

  const active = ACTIVE_STATUSES.has(String(status || "offline").toLowerCase());
  const key = STORAGE_PREFIX + id;
  const previous = phoenix.storage.get(key);

  if (active && previous !== true && !seenThisSession.has(id)) {
    phoenix.ui.notify({
      title: "User is online",
      body: getDisplayName(user, id) + " is now active on Discord.",
      durationMs: 7000,
    });
    seenThisSession.add(id);
  }

  phoenix.storage.set(key, active);
  if (!active) seenThisSession.delete(id);
}

function onPresenceUpdate(payload) {
  try {
    if (!settings.enabled || !payload || !payload.user) return;

    // Ignore guild member presence updates; friend presence updates have no guild_id.
    if (payload.guild_id != null) return;

    const id = String(payload.user.id || "");
    if (!/^\d{17,20}$/.test(id)) return;
    setStatus(id, payload.status, payload.user);
  } catch (error) {
    phoenix.log.error("[Online Tracker] Presence handler failed:", error);
  }
}

function onReadySupplemental(payload) {
  try {
    if (!settings.enabled || !payload || !payload.merged_presences) return;

    const friends = payload.merged_presences.friends;
    if (!Array.isArray(friends)) return;

    for (const presence of friends) {
      if (!presence || !presence.user_id) continue;
      const id = String(presence.user_id);
      if (!/^\d{17,20}$/.test(id)) continue;
      setStatus(id, presence.status, null);
    }
  } catch (error) {
    phoenix.log.error("[Online Tracker] Initial friend presence failed:", error);
  }
}

const presenceUpdate = phoenix.gateway.presenceUpdate;
const readySupplemental = phoenix.gateway.readySupplemental;

if (presenceUpdate) {
  phoenix.on(presenceUpdate, onPresenceUpdate);
  phoenix.log.info("[Online Tracker] Subscribed to presenceUpdate.");
} else {
  phoenix.log.warn("[Online Tracker] presenceUpdate is unavailable in this build.");
}

if (readySupplemental) {
  phoenix.on(readySupplemental, onReadySupplemental);
  phoenix.log.info("[Online Tracker] Subscribed to readySupplemental.");
} else {
  phoenix.log.warn("[Online Tracker] readySupplemental is unavailable; initial friend states will be skipped.");
}
