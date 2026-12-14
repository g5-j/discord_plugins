// @description Notifies when selected Discord friends become active
// @version 1.2.0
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

const diagnostics = {
  presenceEvents: 0,
  readySupplementalEvents: 0,
  lastPresenceAt: "never",
  lastReadySupplementalAt: "never",
  presenceSubscribed: false,
  readySupplementalSubscribed: false,
};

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

function shouldNotify(previousActive, nextActive) {
  return nextActive && previousActive !== true;
}

function notifyActive(user, id) {
  phoenix.ui.notify({
    title: "User is online",
    body: getDisplayName(user, id) + " is now active on Discord.",
    durationMs: 7000,
  });
}

function setStatus(id, status, user) {
  if (!getTrackedIds().has(id)) return;

  const active = ACTIVE_STATUSES.has(String(status || "offline").toLowerCase());
  const key = STORAGE_PREFIX + id;
  const previous = phoenix.storage.get(key);

  if (shouldNotify(previous, active) && !seenThisSession.has(id)) {
    notifyActive(user, id);
    seenThisSession.add(id);
  }

  phoenix.storage.set(key, active);
  if (!active) seenThisSession.delete(id);
}

function onPresenceUpdate(payload) {
  try {
    diagnostics.presenceEvents += 1;
    diagnostics.lastPresenceAt = "received";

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
    diagnostics.readySupplementalEvents += 1;
    diagnostics.lastReadySupplementalAt = "received";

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

function replyPrivately(ctx, message) {
  if (ctx && typeof ctx.reply === "function") {
    ctx.reply(message);
  } else {
    phoenix.log.info("[Online Tracker] " + message);
  }
}

phoenix.commands.register({
  name: "ot-test",
  description: "Send a test notification and check notification logic.",
  execute: (_args, ctx) => {
    try {
      const checks = [
        shouldNotify(false, true) === true,
        shouldNotify(true, true) === false,
        shouldNotify(false, false) === false,
      ];

      if (!checks.every(Boolean)) {
        replyPrivately(ctx, "Online Tracker test failed: transition logic check failed.");
        return;
      }

      phoenix.ui.notify({
        title: "Online Tracker test",
        body: "Test notification delivered. Notification logic: PASS.",
        durationMs: 7000,
      });

      replyPrivately(ctx, "Online Tracker test: PASS. A test notification was triggered; no real user status was changed.");
    } catch (error) {
      phoenix.log.error("[Online Tracker] Test command failed:", error);
      replyPrivately(ctx, "Online Tracker test failed. Check the Sunbird console.");
    }
  },
});

phoenix.commands.register({
  name: "ot-status",
  description: "Show Online Tracker event and configuration diagnostics.",
  execute: (_args, ctx) => {
    const trackedCount = getTrackedIds().size;
    const message = [
      "Online Tracker status",
      "Monitoring: " + (settings.enabled ? "enabled" : "disabled"),
      "Valid tracked IDs: " + trackedCount,
      "presenceUpdate subscribed: " + diagnostics.presenceSubscribed,
      "readySupplemental subscribed: " + diagnostics.readySupplementalSubscribed,
      "presenceUpdate events received: " + diagnostics.presenceEvents,
      "readySupplemental events received: " + diagnostics.readySupplementalEvents,
      "Last presence event: " + diagnostics.lastPresenceAt,
      "Last readySupplemental event: " + diagnostics.lastReadySupplementalAt,
    ].join("\n");

    replyPrivately(ctx, message);
  },
});

const presenceUpdate = phoenix.gateway.presenceUpdate;
const readySupplemental = phoenix.gateway.readySupplemental;

if (presenceUpdate) {
  phoenix.on(presenceUpdate, onPresenceUpdate);
  diagnostics.presenceSubscribed = true;
  phoenix.log.info("[Online Tracker] Subscribed to presenceUpdate.");
} else {
  phoenix.log.warn("[Online Tracker] presenceUpdate is unavailable in this build.");
}

if (readySupplemental) {
  phoenix.on(readySupplemental, onReadySupplemental);
  diagnostics.readySupplementalSubscribed = true;
  phoenix.log.info("[Online Tracker] Subscribed to readySupplemental.");
} else {
  phoenix.log.warn("[Online Tracker] readySupplemental is unavailable; initial friend states will be skipped.");
}
