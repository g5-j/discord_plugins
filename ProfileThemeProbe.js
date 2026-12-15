// @name Profile Theme Probe
// @description Read-only diagnostic for Discord profile theme rendering.
// @version 0.2.0
// @author g5-j
// @permissions hooks discord-read

const PREFIX = "[ProfileThemeProbe]";
const MAX_NODES = 1200;
const MAX_EVENTS = 120;
const MAX_LOG_CHARS = 12000;
const TARGET_IDS = new Set([
  "CheckpointProfileEntrypoint",
  "profile-tab-pages",
  "Avatar",
  "you-banner-color",
  "you-banner-zoom"
]);

let nodeCount = 0;
let profileResponses = 0;
let lastProfileResponse = null;
let recentNodes = [];

function log(...args) {
  phoenix.log.info(PREFIX, ...args);
}

function safeString(value, limit = MAX_LOG_CHARS) {
  try {
    const text = typeof value === "string" ? value : JSON.stringify(value);
    return text.length > limit ? text.slice(0, limit) + "…[truncated]" : text;
  } catch {
    return String(value);
  }
}

function remember(list, value, max) {
  list.push(value);
  if (list.length > max) list.shift();
}

function isRelevant(info) {
  const id = String(info.accessibilityId || "");
  const kind = String(info.kind || "");
  return TARGET_IDS.has(id) || /profile|banner|avatar|user|theme|sheet|modal|popover/i.test(id + " " + kind);
}

function collectTree() {
  const root = phoenix.ui.root();
  if (root == null) return { root: null, visited: 0, anchors: [], neighborhoods: [] };

  const queue = [{ id: root, depth: 0 }];
  const seen = new Set();
  const nodes = new Map();
  let visited = 0;

  while (queue.length && visited < MAX_NODES) {
    const item = queue.shift();
    if (seen.has(item.id)) continue;
    seen.add(item.id);

    const info = phoenix.ui.node(item.id);
    if (!info) continue;
    visited++;

    const record = {
      id: info.id,
      kind: info.kind,
      accessibilityId: info.accessibilityId,
      parent: info.parent,
      children: Array.isArray(info.children) ? info.children.slice() : [],
      depth: item.depth,
      sheet: info.sheet,
      list: info.list,
      on: Array.isArray(info.on) ? info.on.slice() : []
    };
    nodes.set(info.id, record);

    for (const child of record.children) {
      if (queue.length + visited >= MAX_NODES) break;
      queue.push({ id: child, depth: item.depth + 1 });
    }
  }

  const anchors = [...nodes.values()].filter(info => TARGET_IDS.has(String(info.accessibilityId || "")));
  const neighborhoods = [];
  const emitted = new Set();

  for (const anchor of anchors) {
    const ancestorChain = [];
    let parentId = anchor.parent;
    let guard = 0;
    while (parentId != null && guard++ < 8) {
      const parent = nodes.get(parentId);
      if (!parent) {
        ancestorChain.push({ id: parentId, unavailable: true });
        break;
      }
      ancestorChain.push({
        id: parent.id,
        kind: parent.kind,
        accessibilityId: parent.accessibilityId,
        parent: parent.parent,
        childCount: parent.children.length,
        depth: parent.depth
      });
      parentId = parent.parent;
    }

    const descendants = [];
    const childQueue = anchor.children.map(id => ({ id, relativeDepth: 1 }));
    const childSeen = new Set();
    while (childQueue.length && descendants.length < 90) {
      const item = childQueue.shift();
      if (childSeen.has(item.id)) continue;
      childSeen.add(item.id);
      const child = nodes.get(item.id);
      if (!child) {
        descendants.push({ id: item.id, unavailable: true });
        continue;
      }
      descendants.push({
        id: child.id,
        kind: child.kind,
        accessibilityId: child.accessibilityId,
        parent: child.parent,
        childCount: child.children.length,
        depth: child.depth,
        relativeDepth: item.relativeDepth
      });
      if (item.relativeDepth < 4) {
        for (const id of child.children) childQueue.push({ id, relativeDepth: item.relativeDepth + 1 });
      }
    }

    const key = String(anchor.id);
    if (!emitted.has(key)) {
      emitted.add(key);
      neighborhoods.push({
        anchor: {
          id: anchor.id,
          kind: anchor.kind,
          accessibilityId: anchor.accessibilityId,
          parent: anchor.parent,
          childCount: anchor.children.length,
          depth: anchor.depth,
          sheet: anchor.sheet,
          list: anchor.list,
          on: anchor.on
        },
        ancestors: ancestorChain,
        descendants
      });
    }
  }

  const relevantNodes = [...nodes.values()]
    .filter(isRelevant)
    .slice(0, 160)
    .map(info => ({
      id: info.id,
      kind: info.kind,
      accessibilityId: info.accessibilityId,
      parent: info.parent,
      childCount: info.children.length,
      depth: info.depth,
      sheet: info.sheet,
      list: info.list,
      on: info.on
    }));

  return { root, visited, truncated: queue.length > 0, anchors, neighborhoods, relevantNodes };
}

const onNodeRemover = phoenix.ui.onNode({ prefix: "" }, info => {
  nodeCount++;
  const record = {
    id: info.id,
    kind: info.kind,
    accessibilityId: info.accessibilityId,
    parent: info.parent,
    children: Array.isArray(info.children) ? info.children.length : 0,
    sheet: info.sheet,
    list: info.list,
    on: info.on
  };
  remember(recentNodes, record, MAX_EVENTS);

  if (isRelevant(info)) {
    log("Relevant node created:", safeString(record, 700));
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
    const themeColors = profile && typeof profile === "object"
      ? profile.theme_colors ?? null
      : null;

    lastProfileResponse = {
      method: response.method,
      path: response.path,
      status: response.status,
      topLevelKeys: Object.keys(data).slice(0, 40),
      profileKeys: profile && typeof profile === "object" ? Object.keys(profile).slice(0, 60) : [],
      userKeys: user && typeof user === "object" ? Object.keys(user).slice(0, 30) : [],
      themeColors,
      themeColorsType: Array.isArray(themeColors) ? "array" : typeof themeColors
    };

    log("Profile API response:", safeString(lastProfileResponse, 2200));
  }
);

phoenix.commands.register({
  name: "pt-scan",
  description: "Scan profile UI anchors and their surrounding tree",
  execute() {
    const result = collectTree();
    log("UI tree neighborhoods:", safeString(result, MAX_LOG_CHARS));
    return "Profile Theme Probe 0.2.0 scan complete. Check plugin logs for anchor neighborhoods.";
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
      recentRelevantNodes: recentNodes.filter(isRelevant).slice(-40)
    };
    log("Diagnostic status:", safeString(summary, 9000));
    return "Diagnostic status written to Sunbird logs. No profile data was modified.";
  }
});

log("Loaded v0.2.0. Open a Discord profile, then run /pt-scan and /pt-status.");
log("Read-only: records UI tree metadata and profile response field names; it does not modify requests, responses, or account data.");
