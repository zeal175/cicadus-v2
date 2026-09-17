export const LOGOS_NODE = {
  paper: {
    shape: "circle",
    radius: 20,
    fill: "#B7FF77",
    stroke: "#9AE85A",
    strokeWidth: 1.5,
  },
  citation: {
    shape: "circle",
    radius: 7,
    fill: "#0a0a0a",
    stroke: "#3b82f6",
    strokeWidth: 2.25,
  },
  bridge: {
    shape: "circle",
    radius: 9,
    fill: "#0a0a0a",
    stroke: "#38bdf8",
    strokeWidth: 2.5,
  },
  discovery: {
    shape: "circle",
    radius: 8,
    fill: "#0a0a0a",
    stroke: "#f472b6",
    strokeWidth: 2,
  },
};

export const LOGOS_LINK = {
  default: "#3b82f6",
  bridge: "#38bdf8",
  discovery: "#f472b6",
  focused: "#60a5fa",
  conflict: "#ef4444",
  opacity: { default: 0.38, dim: 0.06, neighbor: 0.35, focus: 0.85 },
};

export const LOGOS_SELECTION = {
  dimOpacity: 0.14,
  neighborOpacity: 0.7,
  haloStroke: "#B7FF77",
  haloStrokeWidth: 1.75,
  haloRadiusOffset: 5,
};

export const LOGOS_CONFLICT = {
  stroke: "#ef4444",
  strokeWidth: 1.25,
  radiusOffset: 3,
  opacity: 0.75,
};

export function getLogosLinkStyle(link) {
  if (link?.conflict) {
    return { stroke: LOGOS_LINK.conflict, width: 2.5, opacity: 0.82 };
  }
  if (link?.type === "citation_bridge" || link?.sharedBridge) {
    return { stroke: LOGOS_LINK.bridge, width: 1.35, opacity: 0.5 };
  }
  if (link?.type === "cites_library") {
    return { stroke: LOGOS_LINK.discovery, width: 1.2, opacity: 0.42 };
  }
  return { stroke: LOGOS_LINK.default, width: 1.1, opacity: LOGOS_LINK.opacity.default };
}

export function getLogosNodeStyle(node) {
  if (node.nodeType === "paper") return LOGOS_NODE.paper;
  if (node.nodeType === "discovery") return LOGOS_NODE.discovery;
  if (node.nodeType === "citation") {
    const bridgeCount = node.citedByPaperIds?.length ?? 0;
    return bridgeCount > 1 ? LOGOS_NODE.bridge : LOGOS_NODE.citation;
  }
  return LOGOS_NODE.citation;
}

export function getLogosNodeTypeLabel(node) {
  if (node.nodeType === "paper") return "Library";
  if (node.nodeType === "discovery") return "Citing paper";
  if (node.nodeType === "citation") {
    const bridgeCount = node.citedByPaperIds?.length ?? 0;
    return bridgeCount > 1 ? "Shared reference" : "Reference";
  }
  return null;
}

export function logosNodeHitRadius(style) {
  if (style.shape === "diamond") return Math.max(10, style.size);
  return Math.max(10, style.radius);
}

export function logosDiamondPath(size) {
  const half = size / 2;
  return `M0,${-half} L${half},0 L0,${half} L${-half},0 Z`;
}

export function logosHashUnit(str) {
  let h = 2166136261;
  const input = String(str || "");
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

export function logosLinkKey(link) {
  const source = typeof link?.source === "object" ? link.source?.id : link?.source;
  const target = typeof link?.target === "object" ? link.target?.id : link?.target;
  return `${source || ""}::${target || ""}::${link?.type || ""}`;
}

export function logosMembershipKey(nodes = [], links = []) {
  const nodePart = nodes.map((node) => node.id).filter(Boolean).sort().join("\n");
  const linkPart = links.map(logosLinkKey).sort().join("\n");
  return `${nodePart}|||${linkPart}`;
}
