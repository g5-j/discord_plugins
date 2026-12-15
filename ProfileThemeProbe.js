// @name Profile Theme Probe
// @description Read-only diagnostic for Discord profile theme rendering.
// @version 0.1.0
// @author g5-j
// @permissions hooks discord-read

const PREFIX = "[ProfileThemeProbe]";
const MAX_NODES = 350;
const MAX_EVENTS = 80;

let nodeCount = 0;
let profileResponses = 0;
let lastProfileResponse = null;
let recentNodes = [];
let recentEvents = [];

function log(...args) {
  phoenix.log.info(PREFIX, ...args);
}

function safeString(value, limit = 180) {
  try {
    const text = typeof value === "string" ? value : JSON.stringify(value);
    return text.length > limit ? text.slice(0, limit) + "…" : text;
  } catch {
    return String(value);
  }
}

function remember(list, value, max) {
  list.push(value);
  if (list.length > max) list.shift();
}

function collectTree() {
  const root = phoenix.ui.root();
  if (root == null) return { root: null, visited: 0, matches: [] };

  const queue = [{ id: root, depth: 0 }];
  const seen = new Set();
  const matches = [];
  let visited = 0;

  while (queue.length && visited < MAX_NODES) {
    const item = queue.shift();
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    const info = phoenix.ui.node(item.id);
    if (!info) continue;
    visited++;

    const accessibilityId = info.accessibilityId || "";
    const kind = info.kind || "";
    const text = (accessibilityId + " " + kind).toLowerCase();

    if (
      /profile|banner|user|avatar|theme|sheet|modal|popover/.test(text) ||
      item.depth <= 2
    ) {
      matches.push({
        id: info.id,
        kind: info.kind,
        accessibilityId: info.accessibilityId,
        parent: info.parent,
        childCount: info.children.length,
        depth: item.depth
      });
    }

    for (const child of info.children) {
      if (queue.length + visited >= MAX_NODES) break;
      queue.push({ id: child, depth: item.depth + 1 });
    }
  }

  return { root, visited, matches };
}

const onNodeRemover = phoenix.ui.onNode({ prefix: "" }, info => {
  nodeCount++;
  const record = {
    id: info.id,
    kind: info.kind,
    accessibilityId: info.accessibilityId,
    parent: info.parent,
    children: info.children.length
  };
  remember(recentNodes, record, 100);

  const text = ((info.accessibilityId || "") + " " + (info.kind || "")).toLowerCase();
  if (/profile|banner|user|avatar|theme/.test(text)) {
    log("Relevant node created:", safeString(record, 500));
  }
});

const onEventRemover = phoenix.ui.onEvent("*", ev => {
  const record = {
    event: ev.event,
    node: ev.node,
    accessibilityId: ev.accessibilityId,
    payloadKeys: ev.payload && typeof ev.payload === "object"
      ? Object.keys(ev.payload).slice(0, 20)
      : [],
    messageId: ev.messageId || null
  };
  remember(recentEvents, record, MAX_EVENTS);
  if (/profile|banner|user|avatar|theme/i.test(String(ev.accessibilityId || ""))) {
    log("Relevant UI event:", safeString(record, 500));
  }
});

const responseRemover = phoenix.discord.onResponse(
  { pathIncludes: "/profile" },
  response => {
    profileResponses++;
    const data = response.json();
    if (!data || typeof data !== "object") {
      lastProfileResponse = {
        method: response.method,
        path: response.path,
        status: response.status,
        parseable: false
      };
      log("Profile response received; body was not JSON.");
      return;
    }

    const profile = data.user_profile || data.profile || data;
    const user = data.user || {};
    const themeColors =
      profile && typeof profile === "object"
        ? profile.theme_colors ?? null
        : null;

    lastProfileResponse = {
      method: response.method,
      path: response.path,
      status: response.status,
      topLevelKeys: Object.keys(data).slice(0, 40),
      profileKeys: profile && typeof profile === "object"
        ? Object.keys(profile).slice(0, 60)
        : [],
      userKeys: user && typeof user === "object"
        ? Object.keys(user).slice(0, 30)
        : [],
      themeColors,
      themeColorsType: Array.isArray(themeColors) ? "array" : typeof themeColors
    };

    log("Profile API response:", safeString(lastProfileResponse, 1800));
  }
);

phoenix.commands.register({
  name: "pt-scan",
  description: "Scan the current Phoenix UI tree for profile-related nodes",
  execute() {
    const result = collectTree();
    log("UI tree scan:", safeString(result, 6000));
    return "Profile Theme Probe scan complete. Check Sunbird plugin logs for the UI tree details.";
  }
});

phoenix.commands.register({
  name: "pt-status",
  description: "Show Profile Theme Probe diagnostic counters",
  execute() {
    const summary = {
      nodeEventsObserved: nodeCount,
      profileApiResponses: profileResponses,
      lastProfileResponse,
      recentRelevantNodes: recentNodes.filter(item =>
        /profile|banner|user|avatar|theme/i.test(
          String(item.accessibilityId || "") + " " + String(item.kind || "")
        )
      ).slice(-25),
      recentUiEvents: recentEvents.slice(-20)
    };
    log("Diagnostic status:", safeString(summary, 7000));
    return "Diagnostic status written to Sunbird logs. No profile data was modified.";
  }
});

log("Loaded. Open a Discord profile, then run /pt-scan and /pt-status.");
log("This probe only observes UI metadata and profile response theme fields. It does not modify requests or responses.");
