// @description Notifies when selected Discord friends become active
// @version 1.3.1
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
const userProfiles = new Map();

const diagnostics = {
  presenceEvents: 0,
  trackedPresenceEvents: 0,
  untrackedPresenceEvents: 0,
  guildPresenceEvents: 0,
  readySupplementalEvents: 0,
  lastPresenceAt: "never",
  lastReadySupplementalAt: "never",
  presenceSubscribed: false,
  readySupplementalSubscribed: false,
  notificationsSent: 0,
  duplicateTransitionsSuppressed: 0,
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
  const cached = userProfiles.get(id);
  if (cached && cached.name) return cached.name;
  return "User ID " + id;
}

function getAvatarUrl(user, id) {
  if (user && typeof user.avatar === "string" && user.avatar) {
    const extension = user.avatar.startsWith("a_") ? "gif" : "png";
    return "https://cdn.discordapp.com/avatars/" + id + "/" + user.avatar + "." + extension + "?size=128";
  }
  const cached = userProfiles.get(id);
  return cached && cached.avatarUrl ? cached.avatarUrl : undefined;
}

function rememberProfile(user, id) {
  if (!user || !id) return;
  const name =
    (typeof user.global_name === "string" && user.global_name.trim()) ||
    (typeof user.username === "string" && user.username.trim() && "@" + user.username.trim()) ||
    null;
  const avatarUrl = getAvatarUrl(user, id);
  const previous = userProfiles.get(id) || {};
  userProfiles.set(id, {
    name: name || previous.name || null,
    avatarUrl: avatarUrl || previous.avatarUrl || null,
  });
}

function statusLabel(status) {
  switch (String(status || "").toLowerCase()) {
    case "online":
      return { title: "🟢 Online now", accent: 0xff43b581 };
    case "idle":
      return { title: "🌙 Idle", accent: 0xfffaa61a };
    case "dnd":
      return { title: "⛔ Do Not Disturb", accent: 0xffed4245 };
    default:
      return { title: "Active on Discord", accent: 0xff5865f2 };
  }
}

function shouldNotify(previousActive, nextActive) {
  return nextActive && previousActive !== true;
}

function notifyActive(user, id, status) {
  const label = statusLabel(status);
  const image = getAvatarUrl(user, id);
  const options = {
    title: label.title,
    body: getDisplayName(user, id) + " is now active on Discord.",
    accent: label.accent,
    durationMs: 7000,
    imageShape: "circle",
  };

  // Phoenix currently documents notification images as Desktop-only.
  if (image) options.image = image;

  phoenix.ui.notify(options);
  diagnostics.notificationsSent += 1;
}

function setStatus(id, status, user) {
  if (!getTrackedIds().has(id)) return;

  rememberProfile(user, id);

  const normalizedStatus = String(status || "offline").toLowerCase();
  const active = ACTIVE_STATUSES.has(normalizedStatus);
  const key = STORAGE_PREFIX + id;
  const previous = phoenix.storage.get(key);

  if (shouldNotify(previous, active)) {
    notifyActive(user, id, normalizedStatus);
  } else if (active && previous === true) {
    diagnostics.duplicateTransitionsSuppressed += 1;
  }

  phoenix.storage.set(key, active);
}

function onPresenceUpdate(payload) {
  try {
    diagnostics.presenceEvents += 1;
    diagnostics.lastPresenceAt = "received";

    if (!settings.enabled || !payload || !payload.user) return;

    const id = String(payload.user.id || "");
    if (!/^\d{17,20}$/.test(id)) return;

    // guild_id can be present on valid presence updates. Filter by tracked ID,
    // not by the presence payload's guild context.
    if (payload.guild_id != null) diagnostics.guildPresenceEvents += 1;
    if (!getTrackedIds().has(id)) {
      diagnostics.untrackedPresenceEvents += 1;
      return;
    }

    diagnostics.trackedPresenceEvents += 1;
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
        title: "🟢 Online Tracker test",
        body: "Test notification delivered. Transition logic: PASS.",
        accent: 0xff43b581,
        durationMs: 7000,
      });

      replyPrivately(ctx, "Online Tracker test: PASS. No real user status was changed.");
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
    const message = [
      "Online Tracker status",
      "Monitoring: " + (settings.enabled ? "enabled" : "disabled"),
      "Valid tracked IDs: " + getTrackedIds().size,
      "presenceUpdate subscribed: " + diagnostics.presenceSubscribed,
      "readySupplemental subscribed: " + diagnostics.readySupplementalSubscribed,
      "presenceUpdate events received: " + diagnostics.presenceEvents,
      "Tracked-user presence events processed: " + diagnostics.trackedPresenceEvents,
      "Untracked-user presence events ignored: " + diagnostics.untrackedPresenceEvents,
      "Events containing guild_id: " + diagnostics.guildPresenceEvents,
      "readySupplemental events received: " + diagnostics.readySupplementalEvents,
      "Notifications sent: " + diagnostics.notificationsSent,
      "Duplicate active updates suppressed: " + diagnostics.duplicateTransitionsSuppressed,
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
