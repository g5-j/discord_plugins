// @name Profile Theme Probe
// @description Read-only diagnostic for Discord profile theme rendering.
// @version 0.3.0
// @author g5-j
// @permissions hooks discord-read

const PREFIX = "[ProfileThemeProbe]";
const MAX_NODES = 1600;
const MAX_EVENTS = 500;
const MAX_CAPTURED = 36;
const MAX_LOG_CHARS = 14000;
const TARGET_IDS = new Set([
  "CheckpointProfileEntrypoint",
  "profile-tab-pages",
  "Avatar",
  "you-banner-color",
  "you-banner-zoom"
]);
const RELEVANT_PATTERN = /profile|banner|avatar|theme|user.?card|action.?sheet|modal|popover/i;

let nodeCount = 0;
let profileResponses = 0;
let lastProfileResponse = null;
let recentNodes = [];
let capturedNeighborhoods = [];
let captureSequence = 0;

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
  return TARGET_IDS.has(id) || RELEVANT_PATTERN.test(id + " " + kind);
}

function compactNode(info, depth) {
  return {
    id: info.id,
    kind: info.kind,
    accessibilityId: info.accessibilityId,
    parent: info.parent,
    children: Array.isArray(info.children) ? info.children.slice(0, 80) : [],
    depth,
    sheet: info.sheet,
    list: info.list,
    on: Array.isArray(info.on) ? info.on.slice() : []
  };
}

function captureNeighborhood(seed) {
  const nodes = new Map();
  const seedInfo = phoenix.ui.node(seed.id) || seed;
  if (!seedInfo || seedInfo.id == null) return null;

  nodes.set(seedInfo.id, compactNode(seedInfo, 0));

  let parentId = seedInfo.parent;
  let depth = -1;
  let guard = 0;
  while (parentId != null && guard++ < 10) {
    const parent = phoenix.ui.node(parentId);
    if (!parent) {
      nodes.set(parentId, { id: parentId, unavailable: true, depth });
      break;
    }
    nodes.set(parent.id, compactNode(parent, depth));
    parentId = parent.parent;
    depth--;
  }

  const queue = (Array.isArray(seedInfo.children) ? seedInfo.children : [])
    .slice(0, 80).map(id => ({ id, depth: 1 }));
  let visited = 0;
  while (queue.length && visited < 100) {
    const item = queue.shift();
    if (nodes.has(item.id)) continue;
    const child = phoenix.ui.node(item.id);
    if (!child) {
      nodes.set(item.id, { id: item.id, unavailable: true, depth: item.depth });
      continue;
    }
    const record = compactNode(child, item.depth);
    nodes.set(child.id, record);
    visited++;
    if (item.depth < 3 && Array.isArray(child.children)) {
      for (const id of child.children.slice(0, 40)) {
        queue.push({ id, depth: item.depth + 1 });
      }
    }
  }

  return {
    trigger: {
      id: seedInfo.id,
      kind: seedInfo.kind,
      accessibilityId: seedInfo.accessibilityId,
      parent: seedInfo.parent
    },
    capturedAtEvent: ++captureSequence,
    nodes: [...nodes.values()].slice(0, 150)
  };
}

function collectTree() {
  const root = phoenix.ui.root();
  if (root == null) return { root: null, visited: 0, truncated: false, anchors: [], neighborhoods: [], relevantNodes: [] };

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

    const record = compactNode(info, item.depth);
    nodes.set(info.id, record);
    for (const child of record.children) {
      if (queue.length + visited >= MAX_NODES) break;
      queue.push({ id: child, depth: item.depth + 1 });
    }
  }

  const anchors = [...nodes.values()].filter(info => TARGET_IDS.has(String(info.accessibilityId || "")));
  const neighborhoods = [];

  for (const anchor of anchors) {
    const ancestors = [];
    let parentId = anchor.parent;
    let guard = 0;
    while (parentId != null && guard++ < 10) {
      const parent = nodes.get(parentId);
      if (!parent) {
        ancestors.push({ id: parentId, unavailable: true });
        break;
      }
      ancestors.push({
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
    const childQueue = anchor.children.map(id => ({ id, depth: 1 }));
    const childSeen = new Set();
    while (childQueue.length && descendants.length < 100) {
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
        relativeDepth: item.depth
      });
      if (item.depth < 4) {
        for (const id of child.children) childQueue.push({ id, depth: item.depth + 1 });
      }
    }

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
      ancestors,
      descendants
    });
  }

  const relevantNodes = [...nodes.values()]
    .filter(isRelevant)
    .slice(0, 180)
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
    const snapshot = captureNeighborhood(info);
    if (snapshot) {
      remember(capturedNeighborhoods, snapshot, MAX_CAPTURED);
      log("Captured UI neighborhood:", safeString(snapshot, 3200));
    } else {
      log("Relevant node event:", safeString(record, 700));
    }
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
  description: "Scan current profile UI tree",
  execute() {
    const result = collectTree();
    log("Current UI tree scan:", safeString(result, MAX_LOG_CHARS));
    return "Profile Theme Probe 0.3.0 scan complete. Check plugin logs.";
  }
});

phoenix.commands.register({
  name: "pt-captures",
  description: "Show UI neighborhoods captured automatically during navigation",
  execute() {
    const result = {
      capturedNeighborhoodCount: capturedNeighborhoods.length,
      capturedNeighborhoods
    };
    log("Automatically captured UI neighborhoods:", safeString(result, MAX_LOG_CHARS));
    return "Captured UI neighborhoods written to Sunbird logs. You do not need to keep a profile open.";
  }
});

phoenix.commands.register({
  name: "pt-status",
  description: "Show Profile Theme Probe diagnostic status",
  execute() {
    const summary = {
      version: "0.3.0",
      nodeEventsObserved: nodeCount,
      capturedNeighborhoodCount: capturedNeighborhoods.length,
      profileApiResponses: profileResponses,
      lastProfileResponse,
      recentRelevantNodes: recentNodes.filter(isRelevant).slice(-50)
    };
    log("Diagnostic status:", safeString(summary, 9000));
    return "Diagnostic status written to Sunbird logs. No profile data was modified.";
  }
});

log("Loaded v0.3.0. Navigate normally: open and close profiles, then run /pt-captures and /pt-status.");
log("Automatic capture is read-only and stores bounded UI metadata in memory; it does not modify requests, responses, or account data.");
