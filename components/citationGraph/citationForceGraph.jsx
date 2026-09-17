"use client"

import { useEffect, useRef, useState, useCallback, useMemo } from "react"
import * as d3 from "d3"
import {
  getLogosNodeStyle,
  getLogosNodeTypeLabel,
  logosNodeHitRadius,
  logosDiamondPath,
  getLogosLinkStyle,
  logosHashUnit,
  logosLinkKey,
  logosMembershipKey,
  LOGOS_LINK,
  LOGOS_SELECTION,
  LOGOS_CONFLICT,
} from "@/lib/logosGraphTheme.js"

function linkEndpointId(endpoint) {
  return typeof endpoint === "object" ? endpoint?.id : endpoint
}

function snapshotNodePositions(nodes, map) {
  if (!nodes || !map) return
  for (const node of nodes) {
    if (node?.id && Number.isFinite(node.x) && Number.isFinite(node.y)) {
      map.set(node.id, { x: node.x, y: node.y })
    }
  }
}

function logosPaperIndex(papers) {
  const map = new Map()
  for (const paper of papers) {
    map.set(paper.id, paper)
    if (paper.savedPaperId) map.set(paper.savedPaperId, paper)
    if (String(paper.id).startsWith("paper:")) {
      map.set(String(paper.id).slice("paper:".length), paper)
    }
  }
  return map
}

function logosCitationParentIds(node, links) {
  if (Array.isArray(node.citedByPaperIds) && node.citedByPaperIds.length > 0) {
    return node.citedByPaperIds.filter(Boolean)
  }
  const ids = []
  for (const link of links || []) {
    const source = linkEndpointId(link.source)
    const target = linkEndpointId(link.target)
    if (target === node.id && String(source).startsWith("paper:")) {
      ids.push(String(source).slice("paper:".length))
    } else if (source === node.id && String(target).startsWith("paper:")) {
      ids.push(String(target).slice("paper:".length))
    }
  }
  return ids
}

function logosIsBridgeCitation(node, links) {
  return logosCitationParentIds(node, links).length > 1
}

function logosRingMetrics(width, height, paperCount) {
  const canvasMin = Math.min(width, height)
  const spreadRadius = canvasMin * (paperCount <= 3 ? 0.26 : paperCount <= 6 ? 0.31 : 0.34)
  return {
    centerX: width / 2,
    centerY: height / 2,
    canvasMin,
    spreadRadius,
    uniqueOrbit: 54,
    bridgeRadius: spreadRadius + canvasMin * 0.17,
    discoveryRadius: spreadRadius + canvasMin * 0.26,
  }
}

function logosCircularMeanAngle(points, cx, cy) {
  let sin = 0
  let cos = 0
  for (const point of points) {
    const angle = Math.atan2(point.y - cy, point.x - cx)
    sin += Math.sin(angle)
    cos += Math.cos(angle)
  }
  const mag = Math.hypot(cos, sin)
  if (mag < 0.25) {
    const fallback = Math.atan2(points[0].y - cy, points[0].x - cx)
    return fallback + Math.PI / 2
  }
  return Math.atan2(sin, cos)
}

function computeLogosCitationSlots(nodes, links, { width, height }) {
  const papers = nodes.filter((node) => node.nodeType === "paper")
  const metrics = logosRingMetrics(width, height, papers.length)
  const paperById = logosPaperIndex(papers)
  const uniqueByPaper = new Map()
  const bridgesByKey = new Map()
  const slots = new Map()

  for (const node of nodes) {
    if (node.nodeType !== "citation") continue
    const parentIds = logosCitationParentIds(node, links)
    if (parentIds.length > 1) {
      const key = [...parentIds].sort().join("|")
      if (!bridgesByKey.has(key)) bridgesByKey.set(key, [])
      bridgesByKey.get(key).push(node)
    } else {
      const parentId = parentIds[0] || "_none"
      if (!uniqueByPaper.has(parentId)) uniqueByPaper.set(parentId, [])
      uniqueByPaper.get(parentId).push(node)
    }
  }

  for (const [parentId, group] of uniqueByPaper) {
    const paper = paperById.get(parentId) || paperById.get(`paper:${parentId}`)
    if (!paper || !Number.isFinite(paper.x) || !Number.isFinite(paper.y)) continue
    const outward = Math.atan2(paper.y - metrics.centerY, paper.x - metrics.centerX)
    const ordered = [...group].sort((a, b) => String(a.id).localeCompare(String(b.id)))
    const perRing = 12
    ordered.forEach((node, index) => {
      const ring = Math.floor(index / perRing)
      const indexOnRing = index % perRing
      const countOnRing = Math.min(perRing, ordered.length - ring * perRing)
      const spread = Math.min(Math.PI * 0.9, Math.max(0.28, countOnRing * 0.14))
      const t = countOnRing === 1 ? 0 : indexOnRing / Math.max(countOnRing - 1, 1) - 0.5
      const angle = outward + t * spread
      const radius = metrics.uniqueOrbit + ring * 18
      slots.set(node.id, {
        x: paper.x + Math.cos(angle) * radius,
        y: paper.y + Math.sin(angle) * radius,
      })
    })
  }

  for (const [key, group] of bridgesByKey) {
    const parents = key
      .split("|")
      .map((id) => paperById.get(id) || paperById.get(`paper:${id}`))
      .filter((paper) => paper && Number.isFinite(paper.x) && Number.isFinite(paper.y))
    if (parents.length === 0) continue
    const meanAngle = logosCircularMeanAngle(parents, metrics.centerX, metrics.centerY)
    const ordered = [...group].sort((a, b) => String(a.id).localeCompare(String(b.id)))
    const arc = Math.min(0.7, 0.1 + ordered.length * 0.05)
    const radius = metrics.bridgeRadius + Math.max(0, parents.length - 2) * 16
    ordered.forEach((node, index) => {
      const t = ordered.length === 1 ? 0 : index / Math.max(ordered.length - 1, 1) - 0.5
      const angle = meanAngle + t * arc
      slots.set(node.id, {
        x: metrics.centerX + Math.cos(angle) * radius,
        y: metrics.centerY + Math.sin(angle) * radius,
      })
    })
  }

  return slots
}

function forceLogosCitationSlots(slotFn) {
  let nodes = []
  function force(alpha) {
    const slots = slotFn(nodes)
    const k = 0.22 * alpha
    for (const node of nodes) {
      if (node.nodeType !== "citation") continue
      const slot = slots.get(node.id)
      if (!slot) continue
      node.vx += (slot.x - node.x) * k
      node.vy += (slot.y - node.y) * k
    }
  }
  force.initialize = (initNodes) => {
    nodes = initNodes
  }
  return force
}

function seedLogosPositions(nodes, links, { width, height, positionById }) {
  const paperNodes = nodes.filter((n) => n.nodeType === "paper")
  const discoveryNodes = nodes.filter((n) => n.nodeType === "discovery")
  const citationNodes = nodes.filter((n) => n.nodeType === "citation")
  const paperCount = paperNodes.length
  const metrics = logosRingMetrics(width, height, paperCount)
  const paperPositions = new Map()

  const applySaved = (node) => {
    const saved = positionById?.get(node.id)
    if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)) {
      node.x = saved.x
      node.y = saved.y
      node.vx = 0
      node.vy = 0
      return true
    }
    return false
  }

  paperNodes.forEach((node, i) => {
    if (!applySaved(node)) {
      const angle = (2 * Math.PI * i) / Math.max(paperCount, 1) - Math.PI / 2
      node.x = metrics.centerX + metrics.spreadRadius * Math.cos(angle)
      node.y = metrics.centerY + metrics.spreadRadius * Math.sin(angle)
      node.vx = 0
      node.vy = 0
    }
    paperPositions.set(node.id, {
      x: node.x,
      y: node.y,
      angle: Math.atan2(node.y - metrics.centerY, node.x - metrics.centerX),
    })
  })

  const discoveriesByPaper = new Map()
  for (const node of discoveryNodes) {
    const primaryId = node.citedLibraryPaperIds?.[0]
    const paperNodeId = primaryId ? `paper:${primaryId}` : null
    if (!discoveriesByPaper.has(paperNodeId)) discoveriesByPaper.set(paperNodeId, [])
    discoveriesByPaper.get(paperNodeId).push(node)
  }

  for (const [paperNodeId, group] of discoveriesByPaper) {
    const anchor = paperNodeId ? paperPositions.get(paperNodeId) : null
    const baseAngle = anchor?.angle ?? logosHashUnit(`${paperNodeId || "discovery"}:angle`) * Math.PI * 2
    const arcSpread = Math.min(Math.PI * 0.55, Math.max(0.12, group.length * 0.07))
    group.forEach((node, j) => {
      if (applySaved(node)) return
      const offset =
        group.length === 1 ? 0 : (j / Math.max(group.length - 1, 1) - 0.5) * arcSpread
      const angle = baseAngle + offset
      node.x = metrics.centerX + metrics.discoveryRadius * Math.cos(angle)
      node.y = metrics.centerY + metrics.discoveryRadius * Math.sin(angle)
      node.vx = 0
      node.vy = 0
    })
  }

  const citationSlots = computeLogosCitationSlots(nodes, links, { width, height })
  citationNodes.forEach((node) => {
    const isBridge = logosIsBridgeCitation(node, links)
    if (!isBridge && applySaved(node)) return
    const slot = citationSlots.get(node.id)
    if (slot) {
      node.x = slot.x
      node.y = slot.y
    } else if (!applySaved(node)) {
      const angle = logosHashUnit(`${node.id}:angle`) * Math.PI * 2
      node.x = metrics.centerX + Math.cos(angle) * 36
      node.y = metrics.centerY + Math.sin(angle) * 36
    }
    node.vx = 0
    node.vy = 0
  })
}

function mergeKeptSimNode(prev, incoming) {
  const { x, y, vx, vy, fx, fy, index } = prev
  Object.assign(prev, incoming)
  prev.x = x
  prev.y = y
  prev.vx = vx
  prev.vy = vy
  prev.fx = fx
  prev.fy = fy
  prev.index = index
  return prev
}

function appendLogosSelectionHalo(nodeElement, d) {
  const style = getLogosNodeStyle(d)
  if (style.shape === "diamond") {
    nodeElement
      .insert("path", ".hit-target")
      .attr("class", "selection-halo")
      .attr("d", logosDiamondPath(style.size + LOGOS_SELECTION.haloRadiusOffset * 2))
      .attr("fill", "none")
      .attr("stroke", LOGOS_SELECTION.haloStroke)
      .attr("stroke-width", LOGOS_SELECTION.haloStrokeWidth)
      .attr("stroke-opacity", 0.85)
  } else {
    nodeElement
      .insert("circle", ".hit-target")
      .attr("class", "selection-halo")
      .attr("r", style.radius + LOGOS_SELECTION.haloRadiusOffset)
      .attr("fill", "none")
      .attr("stroke", LOGOS_SELECTION.haloStroke)
      .attr("stroke-width", LOGOS_SELECTION.haloStrokeWidth)
      .attr("stroke-opacity", 0.85)
  }
}

export default function CitationForceGraph({
  data,
  width = 800,
  height = 600,
  onNodeClick,
  onLinkClick,
  zoomLevel = 100,
  selectedNodeId = null,
  /** Saved-paper UUIDs from Logos left rail — camera fits this subgraph */
  focusPaperIds = [],
  /** Logos node click — zoom to this node + 1-hop neighbors */
  focusClusterNodeId = null,
}) {
  const svgRef = useRef(null)
  const containerRef = useRef(null)
  const simulationRef = useRef(null)
  const fitGraphToFocusRef = useRef(null)
  const [dimensions, setDimensions] = useState({ width, height })
  const [hoveredNodeId, setHoveredNodeId] = useState(null)
  const [tooltip, setTooltip] = useState({ visible: false, x: 0, y: 0, content: null })
  const animationPlayedRef = useRef(false)
  const currentDataIdRef = useRef(null)
  const dragStartRef = useRef(null)
  const zoomBehaviorRef = useRef(null)
  const currentTransformRef = useRef(d3.zoomIdentity)
  const [showPanHint, setShowPanHint] = useState(false)
  const positionByIdRef = useRef(new Map())
  const logosMembershipKeyRef = useRef("")
  const logosInitialFitDoneRef = useRef(false)
  const dataRef = useRef(data)
  const selectedNodeIdRef = useRef(selectedNodeId)
  const onNodeClickRef = useRef(onNodeClick)
  const onLinkClickRef = useRef(onLinkClick)
  dataRef.current = data
  selectedNodeIdRef.current = selectedNodeId
  onNodeClickRef.current = onNodeClick
  onLinkClickRef.current = onLinkClick

  const focusPaperIdsKey = useMemo(
    () => (focusPaperIds || []).filter(Boolean).sort().join(","),
    [focusPaperIds]
  )

  const fitGraphToFocus = useCallback((clusterNodeId = null) => {
    if (!svgRef.current || !zoomBehaviorRef.current || !data?.nodes?.length) return
    if (!data?.metadata?.logosNetwork) return

    const selectedIds = focusPaperIdsKey ? focusPaperIdsKey.split(",").filter(Boolean) : []
    const targetNodeIds = new Set()
    const activeClusterId = clusterNodeId || focusClusterNodeId

    if (activeClusterId) {
      targetNodeIds.add(activeClusterId)
      for (const link of data.links || []) {
        const sid = typeof link.source === "object" ? link.source.id : link.source
        const tid = typeof link.target === "object" ? link.target.id : link.target
        if (sid === activeClusterId) targetNodeIds.add(tid)
        if (tid === activeClusterId) targetNodeIds.add(sid)
      }
    } else if (selectedIds.length > 0) {
      const paperNodeIds = selectedIds.map((id) => `paper:${id}`)
      for (const id of paperNodeIds) targetNodeIds.add(id)
      for (const link of data.links || []) {
        const sid = typeof link.source === "object" ? link.source.id : link.source
        const tid = typeof link.target === "object" ? link.target.id : link.target
        if (paperNodeIds.includes(sid)) targetNodeIds.add(tid)
        if (paperNodeIds.includes(tid)) targetNodeIds.add(sid)
      }
    } else {
      for (const node of data.nodes) targetNodeIds.add(node.id)
    }

    const simNodes = simulationRef.current?.nodes() || data.nodes
    const visible = simNodes.filter(
      (n) => targetNodeIds.has(n.id) && Number.isFinite(n.x) && Number.isFinite(n.y)
    )
    if (visible.length === 0) return

    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    for (const n of visible) {
      minX = Math.min(minX, n.x)
      minY = Math.min(minY, n.y)
      maxX = Math.max(maxX, n.x)
      maxY = Math.max(maxY, n.y)
    }

    const pad = activeClusterId ? 56 : selectedIds.length > 0 ? 48 : 32
    const boxW = Math.max(maxX - minX, 48) + pad * 2
    const boxH = Math.max(maxY - minY, 48) + pad * 2
    const midX = (minX + maxX) / 2
    const midY = (minY + maxY) / 2

    const clusterSize = visible.length
    const maxScale = activeClusterId
      ? clusterSize <= 3 ? 2.6 : clusterSize <= 8 ? 2.0 : 1.6
      : selectedIds.length === 1 ? 2.4 : selectedIds.length <= 3 ? 1.75 : 1.45
    const scale = Math.min(
      maxScale,
      Math.max(0.4, Math.min(dimensions.width / boxW, dimensions.height / boxH) * 0.95)
    )

    const tx = dimensions.width / 2 - scale * midX
    const ty = dimensions.height / 2 - scale * midY
    const transform = d3.zoomIdentity.translate(tx, ty).scale(scale)

    currentTransformRef.current = transform
    d3.select(svgRef.current)
      .transition()
      .duration(420)
      .call(zoomBehaviorRef.current.transform, transform)
  }, [data, dimensions.width, dimensions.height, focusPaperIdsKey, focusClusterNodeId])

  fitGraphToFocusRef.current = fitGraphToFocus

  useEffect(() => {
    if (!data?.metadata?.logosNetwork) return
    if (focusClusterNodeId) {
      const timer = window.setTimeout(() => fitGraphToFocusRef.current?.(focusClusterNodeId), 80)
      return () => window.clearTimeout(timer)
    }
    if (!logosInitialFitDoneRef.current) return
    const timer = window.setTimeout(() => fitGraphToFocusRef.current?.(), 160)
    return () => window.clearTimeout(timer)
  }, [focusPaperIdsKey, focusClusterNodeId, dimensions.width, dimensions.height])

  // Memoize relationship colors for better performance
  const relationshipColors = useMemo(() => ({
    background: "#3b82f6",    // Blue - foundational/background knowledge
    methodology: "#8b5cf6",   // Purple - methodological approaches
    comparison: "#f59e0b",    // Amber - comparative analysis
    builds_upon: "#10b981",   // Emerald - builds upon/extends
    critique: "#ef4444",      // Red - criticism/disagreement
    conflict: "#ef4444",      // Red - direct cross-paper conflict
    application: "#84cc16",   // Lime - practical applications
    library: "#a3e635",       // Lime - user's library papers
    citation_bridge: "#38bdf8", // Sky - shared citation bridge
    cites_library: "#f472b6", // Pink - external papers citing library
    unknown: "#9ca3af",       // Gray - unknown relationship
  }), [])

  const getRelationshipColor = useCallback((relationshipType) => {
    if (!relationshipType || typeof relationshipType !== 'string') {
      return relationshipColors.unknown;
    }
    return relationshipColors[relationshipType.toLowerCase()] || relationshipColors.unknown;
  }, [relationshipColors])

  // Optimized resize handler with debouncing
  useEffect(() => {
    if (!containerRef.current) return

    let resizeTimer
    const resizeObserver = new ResizeObserver((entries) => {
      clearTimeout(resizeTimer)
      resizeTimer = setTimeout(() => {
        for (const entry of entries) {
          const { width: newWidth, height: newHeight } = entry.contentRect
          setDimensions({ width: newWidth, height: newHeight })
        }
      }, 100) // Debounce resize events
    })

    resizeObserver.observe(containerRef.current)
    return () => {
      resizeObserver.disconnect()
      clearTimeout(resizeTimer)
    }
  }, [])

  // Update highlighting when selectedNodeId changes
  useEffect(() => {
    if (!svgRef.current) return

    const isLogosNetwork = data?.metadata?.logosNetwork === true
    const svg = d3.select(svgRef.current)
    const nodeGroups = svg.selectAll(".node-group")
    const links = svg.selectAll(".citation-link")

    if (isLogosNetwork) {
      const neighborIds = new Set()
      if (selectedNodeId) {
        neighborIds.add(selectedNodeId)
        for (const link of data?.links || []) {
          const sourceId = typeof link.source === "object" ? link.source?.id : link.source
          const targetId = typeof link.target === "object" ? link.target?.id : link.target
          if (sourceId === selectedNodeId && targetId) neighborIds.add(targetId)
          if (targetId === selectedNodeId && sourceId) neighborIds.add(sourceId)
        }
      }

      nodeGroups.each(function (d) {
        const nodeElement = d3.select(this)
        const isSelected = selectedNodeId === d.id
        nodeElement.style(
          "opacity",
          selectedNodeId
            ? (isSelected
              ? 1
              : neighborIds.has(d.id)
                ? LOGOS_SELECTION.neighborOpacity
                : LOGOS_SELECTION.dimOpacity)
            : 1
        )
        nodeElement.select(".selection-halo").remove()
        if (isSelected) appendLogosSelectionHalo(nodeElement, d)
      })

      links
        .attr("stroke", (d) => getLogosLinkStyle(d).stroke)
        .attr("stroke-opacity", (d) => {
          const style = getLogosLinkStyle(d)
          if (!selectedNodeId) return style.opacity
          const connectsToSelected =
            d.source.id === selectedNodeId || d.target.id === selectedNodeId
          return connectsToSelected ? LOGOS_LINK.opacity.focus : LOGOS_LINK.opacity.dim
        })
        .attr("stroke-width", (d) => {
          const style = getLogosLinkStyle(d)
          if (!selectedNodeId) return style.width
          const connectsToSelected =
            d.source.id === selectedNodeId || d.target.id === selectedNodeId
          return connectsToSelected ? style.width + 1 : Math.max(1, style.width - 0.25)
        })
      return
    }

    // Update node highlighting (citation-tree mode)
    nodeGroups.each(function(d) {
      const nodeElement = d3.select(this)
      const isSelected = selectedNodeId === d.id
      const isParent = d.id === data?.id
      const isMainPaperHighlighted = selectedNodeId && isParent // Highlight main paper when any reference is selected

      // Update node opacity, saturation, and z-index - only dim when a node is actually selected
      const nodeOpacity = selectedNodeId ? (isSelected || isMainPaperHighlighted ? 1.0 : 0.3) : 1.0
      const nodeSaturation = selectedNodeId ? (isSelected || isMainPaperHighlighted ? 1.0 : 0.9) : 1.0
      const nodeZIndex = selectedNodeId ? (isSelected || isMainPaperHighlighted ? 200 : 30) : 40
      nodeElement.select(".main-circle")
        .style("opacity", nodeOpacity)
        .style("filter", `saturate(${nodeSaturation})`)
        .style("z-index", nodeZIndex)

      // Update relationship ring opacity - only dim when a node is actually selected
      const ringOpacity = selectedNodeId ? (isSelected || isMainPaperHighlighted ? 0.6 : 0.2) : 0.6
      nodeElement.select(".relationship-ring")
        .attr("stroke-opacity", ringOpacity)

      // Add or remove highlight ring for selected node or main paper
      if (isSelected || isMainPaperHighlighted) {
        if (nodeElement.select(".highlight-ring").empty()) {
          nodeElement.append("circle")
            .attr("class", "highlight-ring")
            .attr("r", isParent ? 28 : 23)
            .attr("fill", "none")
            .attr("stroke", "#a3e635")
            .attr("stroke-width", 3)
            .attr("stroke-opacity", 0.8)
            .style("filter", "drop-shadow(0 0 8px #a3e635)")
        }
      } else {
        nodeElement.select(".highlight-ring").remove()
      }
    })

    // Update link highlighting and z-index - only dim when a node is actually selected
    links.attr("stroke-opacity", d => {
      if (selectedNodeId) {
        const connectsToSelected = d.source.id === selectedNodeId || d.target.id === selectedNodeId
        const connectsMainToSelected = (d.source.id === data?.id && d.target.id === selectedNodeId) || 
                                      (d.target.id === data?.id && d.source.id === selectedNodeId)
        
        // Make the connecting line between main paper and selected reference more prominent
        if (connectsMainToSelected) {
          return 1.0 // Full opacity for main connection
        } else if (connectsToSelected) {
          return 0.7 // Normal opacity for other connections to selected node
        } else {
          return 0.2 // Dimmed for unconnected links
        }
      }
      return 0.7 // Normal opacity when no node is selected
    })
    .attr("stroke-width", d => {
      if (selectedNodeId) {
        const connectsMainToSelected = (d.source.id === data?.id && d.target.id === selectedNodeId) || 
                                      (d.target.id === data?.id && d.source.id === selectedNodeId)
        
        // Increase thickness for main connection
        if (connectsMainToSelected) {
          return 4 // Thicker line for main connection
        }
      }
      return 2 // Normal thickness
    })
    .style("z-index", d => {
      if (selectedNodeId) {
        const connectsToSelected = d.source.id === selectedNodeId || d.target.id === selectedNodeId
        const connectsMainToSelected = (d.source.id === data?.id && d.target.id === selectedNodeId) || 
                                      (d.target.id === data?.id && d.source.id === selectedNodeId)
        
        // Higher z-index for connecting lines
        if (connectsMainToSelected) {
          console.log("🔍 Setting main connection z-index to 100 for link:", d.source.id, "->", d.target.id)
          return 100 // Highest z-index for main connection
        } else if (connectsToSelected) {
          console.log("🔍 Setting selected connection z-index to 50 for link:", d.source.id, "->", d.target.id)
          return 50 // Medium z-index for other connections to selected node
        } else {
          return 10 // Lower z-index for unconnected links
        }
      }
      return 20 // Normal z-index when no node is selected
    })
  }, [selectedNodeId, data?.id, data?.metadata?.logosNetwork])

  // Optimized drag handlers with minimal DOM manipulation
  const dragstarted = useCallback((event, d) => {
    if (!event.active && simulationRef.current) {
      simulationRef.current.alphaTarget(0.3).restart()
    }
    
    d.fx = d.x
    d.fy = d.y
    dragStartRef.current = Date.now()
    
    setTooltip({ visible: false, x: 0, y: 0, content: null })
    
    // Minimal visual feedback - just selection
    const nodeGroup = d3.select(event.sourceEvent.target.parentNode)
    nodeGroup.raise()
    
    const shape = nodeGroup.select(".main-shape")
    if (!shape.empty()) {
      shape
        .style("stroke", "#ffffff")
        .attr("stroke-width", 3)
    } else {
      nodeGroup.select(".main-circle")
        .style("stroke", "#ffffff")
        .style("stroke-width", "3px")
    }
  }, [])

  const dragged = useCallback((event, d) => {
    d.fx = d.x = event.x
    d.fy = d.y = event.y
    
    // No visual trail effects during drag for better performance
  }, [])

  const dragended = useCallback((event, d) => {
    const isLogos = data?.metadata?.logosNetwork === true
    const isTreeRoot = !isLogos && d.id === data?.id

    if (!event.active && simulationRef.current) {
      simulationRef.current.alphaTarget(0)
    }
    if (!isTreeRoot) {
      d.fx = null
      d.fy = null
    }
    
    const isParent = d.id === data?.id
    const isPaperNode = d.nodeType === "paper"
    const nodeGroup = d3.select(event.sourceEvent.target.parentNode)
    
    if (isLogos) {
      const style = getLogosNodeStyle(d)
      nodeGroup.select(".main-shape")
        .attr("stroke", style.stroke)
        .attr("stroke-width", style.strokeWidth)
      dragStartRef.current = null
      return
    }

    // Quick restoration with correct relationship-based colors
    const borderColor =
      isLogos && isPaperNode
        ? "#64748b"
        : isParent
          ? "#a3e635"
          : getRelationshipColor(d.relationship?.type || "unknown")
    
    nodeGroup.select(".main-circle")
      .style("stroke", borderColor)
      .style("stroke-width", isLogos ? (isPaperNode ? "1.5px" : "1px") : isParent ? "2px" : "4px")
    
    dragStartRef.current = null
  }, [data?.id, data?.metadata?.logosNetwork, getRelationshipColor])

  const ticked = useCallback(() => {
    if (!svgRef.current) return
    
    const svg = d3.select(svgRef.current)
    const g = svg.select("g.graph-content")
    
    // Optimized position updates
    g.selectAll(".citation-link")
      .attr("d", d => `M${d.source.x},${d.source.y} L${d.target.x},${d.target.y}`)
    
    g.selectAll(".node-group")
      .attr("transform", d => `translate(${d.x},${d.y})`)

    snapshotNodePositions(simulationRef.current?.nodes(), positionByIdRef.current)
  }, [])

  const paintLogosNode = useCallback((nodeElement, d) => {
    nodeElement.selectAll("*").remove()
    const style = getLogosNodeStyle(d)
    const selectedNodeId = selectedNodeIdRef.current
    const graph = dataRef.current
    const links = graph?.links || []
    const logosNeighborIds = new Set()
    if (selectedNodeId) {
      logosNeighborIds.add(selectedNodeId)
      for (const link of links) {
        const sourceId = linkEndpointId(link.source)
        const targetId = linkEndpointId(link.target)
        if (sourceId === selectedNodeId && targetId) logosNeighborIds.add(targetId)
        if (targetId === selectedNodeId && sourceId) logosNeighborIds.add(sourceId)
      }
    }

    const isSelected = selectedNodeId === d.id
    const isNeighbor = logosNeighborIds.has(d.id)
    nodeElement.style(
      "opacity",
      selectedNodeId
        ? (isSelected
          ? 1
          : isNeighbor
            ? LOGOS_SELECTION.neighborOpacity
            : LOGOS_SELECTION.dimOpacity)
        : 1
    )

    const hitTarget = nodeElement
      .append("circle")
      .attr("class", "hit-target")
      .attr("r", logosNodeHitRadius(style))
      .attr("fill", "transparent")
      .style("cursor", "pointer")

    if (d.nodeType === "paper" && d.hasConflict) {
      nodeElement
        .append("circle")
        .attr("class", "conflict-halo")
        .attr("r", style.radius + LOGOS_CONFLICT.radiusOffset)
        .attr("fill", "none")
        .attr("stroke", LOGOS_CONFLICT.stroke)
        .attr("stroke-width", LOGOS_CONFLICT.strokeWidth)
        .attr("stroke-opacity", LOGOS_CONFLICT.opacity)
        .style("pointer-events", "none")
    }

    if (style.shape === "diamond") {
      nodeElement
        .append("path")
        .attr("class", "main-shape")
        .attr("d", logosDiamondPath(style.size))
        .attr("fill", style.fill)
        .attr("fill-opacity", style.fillOpacity ?? 1)
        .attr("stroke", style.stroke)
        .attr("stroke-width", style.strokeWidth)
        .style("pointer-events", "none")
    } else {
      nodeElement
        .append("circle")
        .attr("class", "main-shape")
        .attr("r", style.radius)
        .attr("fill", style.fill)
        .attr("stroke", style.stroke)
        .attr("stroke-width", style.strokeWidth)
        .style("pointer-events", "none")
    }

    if (isSelected) appendLogosSelectionHalo(nodeElement, d)

    hitTarget
      .on("click", (event, nodeData) => {
        event.stopPropagation()
        setTooltip({ visible: false, x: 0, y: 0, content: null })
        if (onNodeClickRef.current) {
          const [x, y] = d3.pointer(event, containerRef.current)
          onNodeClickRef.current(nodeData, x, y)
        }
      })
      .call(d3.drag().on("start", dragstarted).on("drag", dragged).on("end", dragended))

    nodeElement
      .on("mouseover", (event, nodeData) => {
        const rect = containerRef.current.getBoundingClientRect()
        const [mouseX, mouseY] = d3.pointer(event, containerRef.current)
        const typeLabel = getLogosNodeTypeLabel(nodeData)
        setTooltip({
          visible: true,
          x: mouseX + rect.left,
          y: mouseY + rect.top - 10,
          content: {
            typeLabel,
            title: nodeData.title || "Untitled",
            authors: Array.isArray(nodeData.authors)
              ? nodeData.authors.slice(0, 2).join(", ") +
                (nodeData.authors.length > 2 ? "..." : "")
              : typeof nodeData.authors === "string"
                ? nodeData.authors
                : "",
            year: nodeData.year,
            citations:
              nodeData.nodeType === "citation"
                ? `${nodeData.citedByPaperIds?.length || 0} papers`
                : nodeData.citations,
          },
        })
      })
      .on("mousemove", (event) => {
        const rect = containerRef.current.getBoundingClientRect()
        const [mouseX, mouseY] = d3.pointer(event, containerRef.current)
        setTooltip((prev) => ({
          ...prev,
          x: mouseX + rect.left,
          y: mouseY + rect.top - 10,
        }))
      })
      .on("mouseout", () => {
        setTooltip({ visible: false, x: 0, y: 0, content: null })
      })
  }, [dragstarted, dragged, dragended])

  const syncLogosNodeChrome = useCallback((nodeElement, d) => {
    const style = getLogosNodeStyle(d)
    nodeElement.select(".hit-target").attr("r", logosNodeHitRadius(style))
    const shape = nodeElement.select(".main-shape")
    if (!shape.empty() && style.shape !== "diamond") {
      shape
        .attr("r", style.radius)
        .attr("fill", style.fill)
        .attr("stroke", style.stroke)
        .attr("stroke-width", style.strokeWidth)
    }
    nodeElement.select(".conflict-halo").remove()
    if (d.nodeType === "paper" && d.hasConflict) {
      nodeElement
        .insert("circle", ".main-shape")
        .attr("class", "conflict-halo")
        .attr("r", style.radius + LOGOS_CONFLICT.radiusOffset)
        .attr("fill", "none")
        .attr("stroke", LOGOS_CONFLICT.stroke)
        .attr("stroke-width", LOGOS_CONFLICT.strokeWidth)
        .attr("stroke-opacity", LOGOS_CONFLICT.opacity)
        .style("pointer-events", "none")
    }
  }, [])

  const applyLogosLinkAttrs = useCallback((selection) => {
    const selectedNodeId = selectedNodeIdRef.current
    selection
      .attr("class", "citation-link")
      .attr("stroke", (d) => getLogosLinkStyle(d).stroke)
      .attr("fill", "none")
      .attr("stroke-opacity", (d) => {
        const style = getLogosLinkStyle(d)
        if (!selectedNodeId) return style.opacity
        const connectsToSelected =
          linkEndpointId(d.source) === selectedNodeId || linkEndpointId(d.target) === selectedNodeId
        return connectsToSelected ? LOGOS_LINK.opacity.focus : LOGOS_LINK.opacity.dim
      })
      .attr("stroke-width", (d) => {
        const style = getLogosLinkStyle(d)
        if (!selectedNodeId) return style.width
        const connectsToSelected =
          linkEndpointId(d.source) === selectedNodeId || linkEndpointId(d.target) === selectedNodeId
        return connectsToSelected ? style.width + 1 : Math.max(1, style.width - 0.25)
      })
      .style("cursor", (d) => (d.conflict ? "pointer" : "default"))
      .on("click", (event, linkData) => {
        if (!linkData.conflict || !onLinkClickRef.current) return
        event.stopPropagation()
        setTooltip({ visible: false, x: 0, y: 0, content: null })
        onLinkClickRef.current(linkData)
      })
  }, [])

  const patchLogosGraph = useCallback((graph) => {
    if (!svgRef.current || !simulationRef.current || !graph?.nodes?.length) return false
    const svg = d3.select(svgRef.current)
    const g = svg.select("g.graph-content")
    if (g.empty()) return false

    const simulation = simulationRef.current
    snapshotNodePositions(simulation.nodes(), positionByIdRef.current)

    const existingById = new Map(simulation.nodes().map((node) => [node.id, node]))
    const incomingNodes = graph.nodes.map((incoming) => {
      const prev = existingById.get(incoming.id)
      if (prev) return mergeKeptSimNode(prev, incoming)
      return { ...incoming }
    })

    seedLogosPositions(incomingNodes, graph.links, {
      width: dimensions.width,
      height: dimensions.height,
      positionById: positionByIdRef.current,
    })

    const nodeById = new Map(incomingNodes.map((node) => [node.id, node]))
    const incomingLinks = (graph.links || []).map((link) => {
      const sourceId = linkEndpointId(link.source)
      const targetId = linkEndpointId(link.target)
      return {
        ...link,
        source: nodeById.get(sourceId) || sourceId,
        target: nodeById.get(targetId) || targetId,
      }
    })

    const nextKey = logosMembershipKey(incomingNodes, graph.links || [])
    const membershipChanged = logosMembershipKeyRef.current !== nextKey
    logosMembershipKeyRef.current = nextKey

    const linkGroup = g.select("g.links")
    const nodeGroup = g.select("g.nodes")
    if (linkGroup.empty() || nodeGroup.empty()) return false

    if (!membershipChanged) {
      const existingLinks = simulation.force("link")?.links() || []
      const incomingByKey = new Map((graph.links || []).map((link) => [logosLinkKey(link), link]))
      for (const prev of existingLinks) {
        const incoming = incomingByKey.get(logosLinkKey(prev))
        if (!incoming) continue
        const source = prev.source
        const target = prev.target
        Object.assign(prev, incoming)
        prev.source = source
        prev.target = target
      }
      applyLogosLinkAttrs(linkGroup.selectAll("path.citation-link"))
      nodeGroup.selectAll("g.node-group").each(function syncStableLogosNode(d) {
        syncLogosNodeChrome(d3.select(this), d)
      })
      return true
    }

    simulation.nodes(incomingNodes)
    const linkForce = simulation.force("link")
    if (linkForce) linkForce.links(incomingLinks)

    const linkSel = linkGroup.selectAll("path.citation-link").data(incomingLinks, logosLinkKey)
    linkSel.exit().remove()
    const linkEnter = linkSel.enter().append("path")
    applyLogosLinkAttrs(linkEnter)
    applyLogosLinkAttrs(linkSel)
    linkSel.merge(linkEnter).attr("d", (d) => `M${d.source.x},${d.source.y} L${d.target.x},${d.target.y}`)

    const nodeSel = nodeGroup.selectAll("g.node-group").data(incomingNodes, (d) => d.id)
    nodeSel.exit().remove()
    const nodeEnter = nodeSel.enter()
      .append("g")
      .attr("class", "node-group")
      .attr("transform", (d) => `translate(${d.x},${d.y})`)
    nodeEnter.each(function enterLogosNode(d) {
      paintLogosNode(d3.select(this), d)
    })
    nodeSel.each(function syncExistingLogosNode(d) {
      syncLogosNodeChrome(d3.select(this), d)
    })

    if (membershipChanged) {
      simulation.alpha(0.12).restart()
    }

    return true
  }, [applyLogosLinkAttrs, dimensions.height, dimensions.width, paintLogosNode, syncLogosNodeChrome])

  const paintLogosNodeRef = useRef(paintLogosNode)
  const patchLogosGraphRef = useRef(patchLogosGraph)
  paintLogosNodeRef.current = paintLogosNode
  patchLogosGraphRef.current = patchLogosGraph
  const isLogosNetworkFlag = data?.metadata?.logosNetwork === true

  // Setup zoom behavior
  useEffect(() => {
    if (!svgRef.current) return

    const svg = d3.select(svgRef.current)

    // Create zoom behavior with mousewheel support
    const zoom = d3.zoom()
      .scaleExtent([0.1, 4]) // Allow zoom from 10% to 400%
      .wheelDelta((event) => {
        // Customize wheel sensitivity
        return -event.deltaY * (event.deltaMode === 1 ? 0.05 : event.deltaMode ? 1 : 0.002)
      })
      .on("zoom", (event) => {
        const g = svg.select("g.graph-content")
        if (!g.empty()) {
          g.attr("transform", event.transform)
          currentTransformRef.current = event.transform
        }
      })

    // Apply zoom behavior to SVG
    svg.call(zoom)
    zoomBehaviorRef.current = zoom

    // Apply initial transform if one exists
    if (currentTransformRef.current) {
      svg.call(zoom.transform, currentTransformRef.current)
    }

    return () => {
      svg.on(".zoom", null)
    }
  }, [dimensions.width, dimensions.height])

  useEffect(() => {
    const graph = dataRef.current
    if (!svgRef.current || !graph?.nodes?.length) return

    const isLogosNetwork = graph?.metadata?.logosNetwork === true

    // Check if this is new data
    const isNewData = currentDataIdRef.current !== graph.id
    if (isNewData) {
      animationPlayedRef.current = false
      currentDataIdRef.current = graph.id
      if (isLogosNetwork) {
        logosInitialFitDoneRef.current = false
        logosMembershipKeyRef.current = ""
      }
      // Reset zoom on new data
      currentTransformRef.current = d3.zoomIdentity
      const svg = d3.select(svgRef.current)
      if (zoomBehaviorRef.current) {
        svg.call(zoomBehaviorRef.current.transform, d3.zoomIdentity)
      }
      // Show pan hint briefly for new graphs
      setShowPanHint(true)
      setTimeout(() => setShowPanHint(false), 3000)
    }

    const svg = d3.select(svgRef.current)
    let g = svg.select("g.graph-content")
    
    if (g.empty()) {
      g = svg.append("g").attr("class", "graph-content")
      // Apply current transform to new g element
      if (currentTransformRef.current) {
        g.attr("transform", currentTransformRef.current)
      }
    }

    snapshotNodePositions(simulationRef.current?.nodes(), positionByIdRef.current)

    // Clear previous elements efficiently
    g.selectAll("*").remove()

    const nodes = graph.nodes.map((node) => ({ ...node }))
    const links = (graph.links || []).map((link) => ({ ...link }))
    const centerX = dimensions.width / 2
    const centerY = dimensions.height / 2
    
    if (isLogosNetwork) {
      seedLogosPositions(nodes, links, {
        width: dimensions.width,
        height: dimensions.height,
        positionById: positionByIdRef.current,
      })
      logosMembershipKeyRef.current = logosMembershipKey(nodes, links)
    } else {
      nodes.forEach((node) => {
        if (!node.x) node.x = centerX
        if (!node.y) node.y = centerY
      })
    }

    // Create simplified link elements
    const linkGroup = g.append("g").attr("class", "links")
    const link = linkGroup
      .selectAll("path")
      .data(links)
      .join("path")
      .attr("class", "citation-link")
      .attr("stroke", (d) =>
        isLogosNetwork
          ? getLogosLinkStyle(d).stroke
          : getRelationshipColor(d.type)
      )
      .attr("fill", "none")
      .attr("stroke-opacity", (d) => {
        if (isLogosNetwork) {
          if (!selectedNodeId) return getLogosLinkStyle(d).opacity;
          const connectsToSelected =
            d.source.id === selectedNodeId || d.target.id === selectedNodeId;
          return connectsToSelected ? LOGOS_LINK.opacity.focus : LOGOS_LINK.opacity.dim;
        }
        if (selectedNodeId) {
          const connectsToSelected =
            d.source.id === selectedNodeId || d.target.id === selectedNodeId;
          const connectsMainToSelected =
            (d.source.id === data?.id && d.target.id === selectedNodeId) ||
            (d.target.id === data?.id && d.source.id === selectedNodeId);

          if (connectsMainToSelected) {
            return 1.0;
          }
          if (connectsToSelected) {
            return 0.7;
          }
          return 0.2;
        }
        return 0.7;
      })
      .attr("stroke-width", (d) => {
        if (isLogosNetwork) {
          const style = getLogosLinkStyle(d);
          if (!selectedNodeId) return style.width;
          const connectsToSelected =
            d.source.id === selectedNodeId || d.target.id === selectedNodeId;
          return connectsToSelected ? style.width + 1 : Math.max(1, style.width - 0.25);
        }
        if (selectedNodeId) {
          const connectsMainToSelected =
            (d.source.id === data?.id && d.target.id === selectedNodeId) ||
            (d.target.id === data?.id && d.source.id === selectedNodeId);

          if (connectsMainToSelected) {
            return 4;
          }
        }
        return 2;
      })
      .style("z-index", d => {
        if (selectedNodeId) {
          const connectsToSelected = d.source.id === selectedNodeId || d.target.id === selectedNodeId
          const connectsMainToSelected = (d.source.id === data?.id && d.target.id === selectedNodeId) || 
                                        (d.target.id === data?.id && d.source.id === selectedNodeId)
          
          // Higher z-index for connecting lines
          if (connectsMainToSelected) {
            return 100 // Highest z-index for main connection
          } else if (connectsToSelected) {
            return 50 // Medium z-index for other connections to selected node
          } else {
            return 10 // Lower z-index for unconnected links
          }
        }
        return 20 // Normal z-index when no node is selected
      })
      .attr("d", d => `M${centerX},${centerY} L${centerX},${centerY}`)
      .style("cursor", (d) => d.conflict ? "pointer" : "default")
      .on("click", (event, linkData) => {
        if (!linkData.conflict || !onLinkClickRef.current) return
        event.stopPropagation()
        setTooltip({ visible: false, x: 0, y: 0, content: null })
        onLinkClickRef.current(linkData)
      })

    const nodeGroup = g.append("g").attr("class", "nodes")
    const node = nodeGroup
      .selectAll("g")
      .data(nodes, d => d.id)
      .join("g")
      .attr("class", "node-group")
      .attr("transform", (d) =>
        Number.isFinite(d.x) && Number.isFinite(d.y)
          ? `translate(${d.x},${d.y})`
          : `translate(${centerX}, ${centerY})`
      )

    // Simplified node structure for better performance
    node.each(function(d) {
      const nodeElement = d3.select(this)

      if (isLogosNetwork) {
        paintLogosNodeRef.current(nodeElement, d)
        return
      }

      const isParent = d.id === graph.id
      const isPaperNode = d.nodeType === "paper"
      const isCitationNode = d.nodeType === "citation"
      const isDiscoveryNode = d.nodeType === "discovery"
      const isSelected = selectedNodeId === d.id

      // Main node circle with relationship-based border color
      const relationshipType = d.relationship?.type || "unknown"
      const borderColor = isLogosNetwork
        ? isPaperNode
          ? "#64748b"
          : getRelationshipColor(relationshipType)
        : isParent || isPaperNode
          ? "#a3e635"
          : getRelationshipColor(relationshipType)

      const fillColor = isLogosNetwork
        ? isPaperNode
          ? "#e2e8f0"
          : isDiscoveryNode
            ? "#f472b6"
            : isCitationNode
              ? "#94a3b8"
              : "#18181b"
        : isParent || isPaperNode
          ? "#a3e635"
          : isCitationNode
            ? "#0f172a"
            : "#18181b"

      const nodeRadius = isLogosNetwork
        ? isPaperNode
          ? 11
          : isDiscoveryNode
            ? 11
            : isCitationNode
              ? 4
              : 12
        : isParent || isPaperNode
          ? 24
          : isCitationNode
            ? 10
            : 17
      
      // Apply highlighting based on selection - only dim when a node is actually selected
      const isMainPaperHighlighted = selectedNodeId && isParent // Highlight main paper when any reference is selected
      const nodeOpacity = selectedNodeId ? (isSelected || isMainPaperHighlighted ? 1.0 : 0.3) : 1.0
      const nodeSaturation = selectedNodeId ? (isSelected || isMainPaperHighlighted ? 1.0 : 0.9) : 1.0
      const strokeOpacity = selectedNodeId ? (isSelected || isMainPaperHighlighted ? 1.0 : 0.5) : 1.0
      const fillOpacity = selectedNodeId ? (isSelected || isMainPaperHighlighted ? 1.0 : 0.4) : 1.0
      
      // Debug logging to check relationship types
      if (!isParent && !isLogosNetwork) {
        console.log(`Node "${d.title}" has relationship type: "${relationshipType}" -> color: ${borderColor}`)
      }
      
      const mainCircle = nodeElement.append("circle")
        .attr("class", "main-circle")
        .attr("r", nodeRadius)
        .attr("fill", fillColor)
        .attr("stroke", borderColor)
        .attr("stroke-width", isLogosNetwork ? (isPaperNode || isDiscoveryNode ? 1.5 : 1) : isParent || isPaperNode ? 2 : isCitationNode ? 2 : 4) // Thicker border for child nodes to show relationship color clearly
        .style("cursor", "pointer")
        .style("opacity", nodeOpacity)
        .style("filter", `saturate(${nodeSaturation})`)
        .style("z-index", selectedNodeId ? (isSelected || isMainPaperHighlighted ? 200 : 30) : 40)

      // Relationship indicator for children
      if (!isParent && !isCitationNode && d.relationship?.type) {
        nodeElement.append("circle")
          .attr("class", "relationship-ring")
          .attr("r", 20)
          .attr("fill", "none")
          .attr("stroke", getRelationshipColor(d.relationship.type))
          .attr("stroke-width", 1)
          .attr("stroke-opacity", selectedNodeId ? (isSelected || isMainPaperHighlighted ? 0.6 : 0.2) : 0.6)
      }

      // Add highlight ring for selected node or main paper
      if (isSelected || isMainPaperHighlighted) {
        nodeElement.append("circle")
          .attr("class", "highlight-ring")
          .attr("r", isParent ? 28 : nodeRadius + 5)
          .attr("fill", "none")
          .attr("stroke", isLogosNetwork ? "#e2e8f0" : "#a3e635")
          .attr("stroke-width", isLogosNetwork ? 2 : 3)
          .attr("stroke-opacity", 0.8)
          .style("filter", isLogosNetwork ? "none" : "drop-shadow(0 0 8px #a3e635)")
      }

      // Simplified event handlers
      mainCircle
        .on("click", (event, d) => {
          event.stopPropagation()
          setTooltip({ visible: false, x: 0, y: 0, content: null })
          
          if (onNodeClickRef.current) {
            const [x, y] = d3.pointer(event, containerRef.current)
            onNodeClickRef.current(d, x, y)
          }
        })
        .call(d3.drag()
          .on("start", dragstarted)
          .on("drag", dragged)
          .on("end", dragended))

      // Optimized hover effects
      nodeElement
        .on("mouseover", (event, d) => {
          const rect = containerRef.current.getBoundingClientRect()
          const [mouseX, mouseY] = d3.pointer(event, containerRef.current)
          
          setTooltip({
            visible: true,
            x: mouseX + rect.left,
            y: mouseY + rect.top - 10,
            content: {
              title: d.title || "Untitled",
              authors: Array.isArray(d.authors)
                ? d.authors.slice(0, 2).join(", ") + (d.authors.length > 2 ? "..." : "")
                : typeof d.authors === "string"
                  ? d.authors
                  : "",
              year: d.year,
              citations: d.nodeType === "citation" ? `${d.citations || 0} selected papers` : d.citations,
              relationship: d.relationship?.type
            }
          })
        })
        .on("mousemove", (event, d) => {
          const rect = containerRef.current.getBoundingClientRect()
          const [mouseX, mouseY] = d3.pointer(event, containerRef.current)
          
          setTooltip(prev => ({
            ...prev,
            x: mouseX + rect.left,
            y: mouseY + rect.top - 10
          }))
        })
        .on("mouseout", () => {
          setTooltip({ visible: false, x: 0, y: 0, content: null })
        })
    })

    // Simplified entrance animation
    const shouldAnimate = !animationPlayedRef.current && isNewData
    
    if (shouldAnimate) {
      node
        .style("opacity", 0)
        .transition()
        .duration(isLogosNetwork ? 280 : 500)
        .delay(isLogosNetwork ? 0 : (d, i) => i * 50)
        .style("opacity", 1)

      link
        .attr("stroke-opacity", 0)
        .transition()
        .duration(isLogosNetwork ? 360 : 800)
        .delay(isLogosNetwork ? 40 : 200)
        .attr("stroke-opacity", (d) =>
          isLogosNetwork ? getLogosLinkStyle(d).opacity : 0.7
        )
    }

    // Calculate zoom-adjusted parameters
    const zoomFactor = zoomLevel / 100
    const baseDistance = dimensions.width < 600 ? 100 : 140
    const adjustedDistance = baseDistance * (1 + (1 - zoomFactor) * 0.5) // Increase distance when zoomed out
    const adjustedCharge = -250 * (1 + (1 - zoomFactor) * 0.3) // Increase repulsion when zoomed out
    const adjustedCollisionRadius = 30 * (1 + (1 - zoomFactor) * 0.2) // Increase collision radius when zoomed out

    const paperCount = nodes.filter((n) => n.nodeType === "paper").length
    const logosMetrics = logosRingMetrics(dimensions.width, dimensions.height, paperCount)
    const logosCitationLinkDistance = Math.min(52, 260 / Math.max(5, Math.sqrt(nodes.length)))
    const logosPaperLinkDistance = Math.min(170, 78 + paperCount * 14)
    const logosDiscoveryLinkDistance = Math.min(220, logosPaperLinkDistance + 48)
    const logosBridgeLinkDistance = Math.max(96, logosMetrics.bridgeRadius * 0.62)
    const logosBridgeIds = new Set(
      nodes
        .filter((node) => node.nodeType === "citation" && logosIsBridgeCitation(node, links))
        .map((node) => node.id)
    )
    const logosLinkDistance = (link) => {
      const sid = linkEndpointId(link.source)
      const tid = linkEndpointId(link.target)
      const bothPapers = String(sid).startsWith("paper:") && String(tid).startsWith("paper:")
      const involvesDiscovery =
        String(sid).startsWith("discovery:") || String(tid).startsWith("discovery:")
      const involvesPaper =
        String(sid).startsWith("paper:") || String(tid).startsWith("paper:")
      if (bothPapers) return logosPaperLinkDistance
      if (involvesDiscovery && involvesPaper) return logosDiscoveryLinkDistance
      if (logosBridgeIds.has(sid) || logosBridgeIds.has(tid)) return logosBridgeLinkDistance
      return logosCitationLinkDistance
    }
    const logosGlobalCharge = -28 * Math.sqrt(Math.min(nodes.length, 80))
    const logosCharge = (node) => {
      if (node.nodeType === "paper" || node.nodeType === "discovery") {
        return logosGlobalCharge * 2.2
      }
      if (logosBridgeIds.has(node.id)) {
        return logosGlobalCharge * 1.35
      }
      return logosGlobalCharge
    }
    const restoredCount = isLogosNetwork
      ? nodes.filter((node) => node.nodeType === "paper" && positionByIdRef.current.has(node.id)).length
      : 0
    const hasRestoredLayout = isLogosNetwork && restoredCount > paperCount * 0.45

    const simulation = d3.forceSimulation(nodes)
      .force("link", d3.forceLink(links).id(d => d.id)
        .distance(isLogosNetwork ? logosLinkDistance : adjustedDistance)
        .strength(isLogosNetwork ? (link) => {
          const sid = linkEndpointId(link.source)
          const tid = linkEndpointId(link.target)
          const bothPapers = String(sid).startsWith("paper:") && String(tid).startsWith("paper:")
          const involvesDiscovery =
            String(sid).startsWith("discovery:") || String(tid).startsWith("discovery:")
          if (bothPapers) return 0.28
          if (involvesDiscovery) return 0.2
          if (logosBridgeIds.has(sid) || logosBridgeIds.has(tid)) return 0.12
          return 0.55
        } : 0.6))
      .force("charge", d3.forceManyBody()
        .strength(isLogosNetwork ? logosCharge : adjustedCharge)
        .distanceMax(isLogosNetwork ? Math.min(360, dimensions.width * 0.82) : 150 * (1 + (1 - zoomFactor) * 0.3)))
      .force("center", d3.forceCenter(centerX, centerY).strength(isLogosNetwork ? 0.16 : 0.3))
      .force("paperRing", isLogosNetwork
        ? d3.forceRadial(
            (d) => (d.nodeType === "paper" ? logosMetrics.spreadRadius : 0),
            centerX,
            centerY
          ).strength((d) => (d.nodeType === "paper" ? 0.55 : 0))
        : null)
      .force("citationSlots", isLogosNetwork
        ? forceLogosCitationSlots((simNodes) =>
            computeLogosCitationSlots(simNodes, links, {
              width: dimensions.width,
              height: dimensions.height,
            })
          )
        : null)
      .force("collision", d3.forceCollide().radius((d) => {
        if (isLogosNetwork) {
          if (d.nodeType === "paper") return 32 + Math.min(paperCount, 8) * 2
          if (d.nodeType === "discovery") return 18 + Math.min(paperCount, 8) * 2
          if (d.nodeType === "citation") return getLogosNodeStyle(d).radius + 6
          return 10
        }
        if (d.nodeType === "paper") return adjustedCollisionRadius + 10
        if (d.nodeType === "citation") return Math.max(16, adjustedCollisionRadius - 10)
        return adjustedCollisionRadius
      }).strength(isLogosNetwork ? 0.8 : 0.7))
      .alphaDecay(isLogosNetwork ? 0.032 : 0.02)
      .velocityDecay(isLogosNetwork ? 0.68 : 0.5)
      .alpha(isLogosNetwork ? (hasRestoredLayout ? 0.24 : 0.38) : 0.3)
      .on("tick", ticked)

    if (isLogosNetwork) {
      simulation.on("end", () => {
        if (logosInitialFitDoneRef.current) return
        logosInitialFitDoneRef.current = true
        fitGraphToFocusRef.current?.()
      })
    }

    simulationRef.current = simulation

    // Pin tree root to center (citation-tree mode only — Logos PKM graph stays free-form)
    const rootNode = nodes.find(n => n.id === graph.id)
    if (rootNode && !isLogosNetwork) {
      rootNode.fx = centerX
      rootNode.fy = centerY
    }

    // Start simulation immediately for better responsiveness
    if (shouldAnimate && !isLogosNetwork) {
      simulation.alpha(0.1)
      setTimeout(() => {
        simulation.alpha(0.3).restart()
        animationPlayedRef.current = true
      }, 300)
    } else {
      animationPlayedRef.current = true
    }

    // Cleanup
    return () => {
      if (simulationRef.current) {
        simulationRef.current.stop()
      }
    }
  }, [
    isLogosNetworkFlag,
    data?.id,
    isLogosNetworkFlag ? null : data,
    dimensions.width,
    dimensions.height,
    isLogosNetworkFlag ? null : zoomLevel,
    getRelationshipColor,
    dragstarted,
    dragged,
    dragended,
    ticked,
  ])

  useEffect(() => {
    if (!isLogosNetworkFlag || !data?.nodes?.length) return
    if (!simulationRef.current) return
    if (currentDataIdRef.current !== data.id) return
    patchLogosGraphRef.current?.(data)
  }, [data, isLogosNetworkFlag])

  // Zoom control handlers
  const handleZoomIn = useCallback(() => {
    if (!svgRef.current || !zoomBehaviorRef.current) return
    const svg = d3.select(svgRef.current)
    svg.transition().duration(300).call(zoomBehaviorRef.current.scaleBy, 1.3)
  }, [])

  const handleZoomOut = useCallback(() => {
    if (!svgRef.current || !zoomBehaviorRef.current) return
    const svg = d3.select(svgRef.current)
    svg.transition().duration(300).call(zoomBehaviorRef.current.scaleBy, 0.7)
  }, [])

  const handleZoomReset = useCallback(() => {
    if (!svgRef.current || !zoomBehaviorRef.current) return
    const svg = d3.select(svgRef.current)
    svg.transition().duration(500).call(zoomBehaviorRef.current.transform, d3.zoomIdentity)
  }, [])

  return (
    <div ref={containerRef} className="w-full h-full relative bg-[#1e1e1e]">
      <style>{`
        .node-group {
          transition: opacity 0.2s ease;
        }
        
        .citation-link {
          transition: stroke-opacity 0.2s ease;
        }
        
        .main-circle {
          transition: stroke 0.2s ease, stroke-width 0.2s ease, opacity 0.3s ease;
        }
        
        .relationship-ring {
          transition: stroke-opacity 0.3s ease;
        }
        
        .highlight-ring {
          transition: all 0.3s ease;
          animation: pulse-glow 2s ease-in-out infinite;
        }

        .selection-halo {
          animation: none;
        }
        
        @keyframes pulse-glow {
          0%, 100% {
            stroke-opacity: 0.8;
            filter: drop-shadow(0 0 8px #a3e635);
          }
          50% {
            stroke-opacity: 1;
            filter: drop-shadow(0 0 12px #a3e635);
          }
        }
        
        .citation-tooltip {
          transition: all 0.15s ease;
          backdrop-filter: blur(8px);
          border: 1px solid rgba(163, 230, 53, 0.2);
        }

        svg:active {
          cursor: grabbing !important;
        }

        @keyframes fade-in-out {
          0% {
            opacity: 0;
            transform: translateX(-50%) translateY(-8px);
          }
          10% {
            opacity: 1;
            transform: translateX(-50%) translateY(0);
          }
          90% {
            opacity: 1;
            transform: translateX(-50%) translateY(0);
          }
          100% {
            opacity: 0;
            transform: translateX(-50%) translateY(-8px);
          }
        }

        .animate-fade-in-out {
          animation: fade-in-out 3s ease-in-out forwards;
        }
      `}</style>
      
      <svg 
        ref={svgRef} 
        width="100%" 
        height="100%" 
        viewBox={`0 0 ${dimensions.width} ${dimensions.height}`}
        preserveAspectRatio="xMidYMid meet"
        style={{ cursor: 'grab' }}
        onClick={() => {
          setTooltip({ visible: false, x: 0, y: 0, content: null })
        }}
      />

      {/* Pan & Zoom Hint */}
      {showPanHint && (
        <div className="absolute top-4 left-1/2 -translate-x-1/2 bg-[#121212]/95 border border-white/[0.12] rounded-lg px-3 py-2 backdrop-blur-sm pointer-events-none animate-fade-in-out">
          <div className="text-[11px] text-white/70 flex items-center gap-2">
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M8 3v10M3 8h10" />
            </svg>
            <span>Drag to pan • Scroll to zoom</span>
          </div>
        </div>
      )}

      {/* Zoom Controls */}
      <div className="absolute bottom-4 right-4 flex flex-col gap-1.5 bg-[#121212]/90 border border-white/[0.08] rounded-lg p-1.5 backdrop-blur-sm">
        <button
          onClick={handleZoomIn}
          className="flex items-center justify-center w-8 h-8 rounded-md bg-[#1B1B1B] hover:bg-white/[0.08] text-white/60 hover:text-white transition-colors"
          title="Zoom in"
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2">
            <line x1="8" y1="4" x2="8" y2="12" />
            <line x1="4" y1="8" x2="12" y2="8" />
          </svg>
        </button>
        <button
          onClick={handleZoomOut}
          className="flex items-center justify-center w-8 h-8 rounded-md bg-[#1B1B1B] hover:bg-white/[0.08] text-white/60 hover:text-white transition-colors"
          title="Zoom out"
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2">
            <line x1="4" y1="8" x2="12" y2="8" />
          </svg>
        </button>
        <button
          onClick={handleZoomReset}
          className="flex items-center justify-center w-8 h-8 rounded-md bg-[#1B1B1B] hover:bg-white/[0.08] text-white/60 hover:text-white transition-colors"
          title="Reset zoom"
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="8" cy="8" r="5" />
            <line x1="8" y1="6" x2="8" y2="10" />
            <line x1="6" y1="8" x2="10" y2="8" />
          </svg>
        </button>
      </div>
      
      {/* Optimized Tooltip */}
      {tooltip.visible && tooltip.content && (
        <div 
          className="citation-tooltip fixed pointer-events-none z-50 bg-[#2a2a2a] border border-[#404040] rounded-lg px-3 py-2 shadow-xl max-w-xs"
          style={{ 
            left: tooltip.x + 10, 
            top: tooltip.y - 10,
            transform: 'translateY(-100%)'
          }}
        >
          <div className="text-white text-sm font-medium mb-1 truncate">
            {tooltip.content.typeLabel && (
              <span className="text-[10px] uppercase tracking-wide text-white/45 mr-2">
                {tooltip.content.typeLabel}
              </span>
            )}
            {tooltip.content.title}
          </div>
          {tooltip.content.authors && (
            <div className="text-gray-400 text-xs mb-1">
              {tooltip.content.authors}
            </div>
          )}
          <div className="flex items-center gap-2 text-xs">
            {tooltip.content.year && (
              <span className="text-gray-300">{tooltip.content.year}</span>
            )}
            {tooltip.content.citations !== undefined && (
              <span className="text-blue-400">{tooltip.content.citations} citations</span>
            )}
          </div>
          {tooltip.content.relationship && (
            <div 
              className="text-xs mt-1 capitalize font-medium"
              style={{ color: getRelationshipColor(tooltip.content.relationship) }}
            >
              {tooltip.content.relationship.replace('_', ' ')}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
