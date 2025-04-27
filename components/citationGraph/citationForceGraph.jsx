"use client"

import { useState, useEffect, useRef, useCallback } from "react"
import { RefreshCw, ZoomIn, ZoomOut } from "lucide-react"
import { Button } from "@/components/ui/button"
import { CircularProgress } from "@/components/ui/circular-progress"
import * as d3 from "d3"

export default function CitationForceGraph({ data, width = 800, height = 600, onSelectNode, zoomLevel = 1 }) {
  // State for graph data
  const [nodes, setNodes] = useState(data?.nodes || [])
  const [links, setLinks] = useState(data?.links || [])
  const [hoveredNode, setHoveredNode] = useState(null)
  const [tooltipPosition, setTooltipPosition] = useState({ x: 0, y: 0 })
  const [forceGraph, setForceGraph] = useState(null)
  const [draggedNodes, setDraggedNodes] = useState({})
  const [loading, setLoading] = useState(false)
  const [simulationActive, setSimulationActive] = useState(true)

  // State for dragging and panning
  const [isDragging, setIsDragging] = useState(false)
  const [draggingNodeId, setDraggingNodeId] = useState(null)
  const [dragStartPos, setDragStartPos] = useState(null)
  const [zoom, setZoom] = useState(zoomLevel / 100)
  const [viewBox, setViewBox] = useState({ x: 0, y: 0, width: width, height: height })
  const [isPanning, setIsPanning] = useState(false)
  const [panStart, setPanStart] = useState({ x: 0, y: 0 })
  const [focusedNodeId, setFocusedNodeId] = useState(null)
  const [selectedNodeId, setSelectedNodeId] = useState(null)

  // Update nodes and links when data changes
  useEffect(() => {
    if (data?.nodes && data?.links) {
      setNodes(data.nodes)
      setLinks(data.links)
      // Initialize force graph with new data
      if (forceGraph) {
        forceGraph.nodes = data.nodes
        forceGraph.links = data.links
        if (forceGraph?.restart) {
          forceGraph.restart() // this is the correct method you defined
        }
      }
    }
  }, [data])

  // Refs
  const containerRef = useRef(null)
  const svgRef = useRef(null)
  const initializedRef = useRef(false)
  const positioningRef = useRef(false)
  const renderingRef = useRef(false)
  const renderNodesRef = useRef(null)
  const pointerDownTimeRef = useRef(0)

  useEffect(() => {
    setZoom(zoomLevel / 100)
  }, [zoomLevel])

  const toggleSimulation = useCallback(() => {
    setSimulationActive((prev) => {
      const newState = !prev

      if (forceGraph && forceGraph.simulation) {
        if (newState) {
          // "Resume" simulation - just for UI state, nodes will still be fixed
          console.log("Simulation toggled on (UI only)")
        } else {
          // "Pause" simulation - already paused, just update UI state
          console.log("Simulation toggled off (UI only)")
        }
      }

      return newState
    })
  }, [forceGraph])

  // Handler for starting node drag
  const handleDragStart = useCallback(
    (event, nodeId) => {
      console.log("Starting drag for node:", nodeId)
      setIsDragging(true)
      setDraggingNodeId(nodeId)

      // Store initial cursor position
      const clientX = event.clientX || (event.touches && event.touches[0].clientX)
      const clientY = event.clientY || (event.touches && event.touches[0].clientY)

      // Find the node's current position
      const node = nodes.find((n) => n.id === nodeId)
      if (node) {
        // Store the node's current position as the drag start reference
        setDragStartPos({
          x: node.x,
          y: node.y,
          clientX: clientX,
          clientY: clientY,
        })
      }

      // Prevent default to avoid text selection during drag
      event.preventDefault()
    },
    [nodes],
  )

  // Enhanced relationship link styling
  const createSemanticLink = useCallback((source, target, link) => {
    const linkGroup = document.createElementNS("http://www.w3.org/2000/svg", "g")

    const relationshipStyles = {
      methodology: { color: "#666666", label: "Methods" },
      background: { color: "#555555", label: "Background" },
      improvement: { color: "#777777", label: "Improvement" },
      application: { color: "#666666", label: "Application" },
      validation: { color: "#555555", label: "Validation" },
      comparison: { color: "#777777", label: "Comparison" },
      critique: { color: "#666666", label: "Critique" },
    }

    let relType = "background"
    if (link?.relationship?.type) relType = link.relationship.type
    else if (link?.type) relType = link.type

    const style = relationshipStyles[relType] || relationshipStyles.background

    const linkLine = document.createElementNS("http://www.w3.org/2000/svg", "line")
    linkLine.setAttribute("x1", source.x)
    linkLine.setAttribute("y1", source.y)
    linkLine.setAttribute("x2", target.x)
    linkLine.setAttribute("y2", target.y)
    linkLine.setAttribute("stroke", style.color)
    linkLine.setAttribute("stroke-width", "1.5")
    linkLine.setAttribute("stroke-opacity", "0.6")
    linkLine.setAttribute("data-source", source.id)
    linkLine.setAttribute("data-target", target.id)

    // Different dash patterns for different relationship types
    switch (relType) {
      case "methodology":
        linkLine.setAttribute("stroke-dasharray", "5,5")
        break
      case "improvement":
        linkLine.setAttribute("stroke-dasharray", "10,5")
        break
      case "application":
        linkLine.setAttribute("stroke-dasharray", "2,2")
        break
      case "validation":
        linkLine.setAttribute("stroke-dasharray", "8,2,2,2")
        break
      case "critique":
        linkLine.setAttribute("stroke-dasharray", "3,3,10,3")
        break
      default:
        linkLine.setAttribute("stroke-dasharray", "4,4")
    }

    // Add subtle hover effect
    linkLine.addEventListener("mouseenter", () => {
      linkLine.setAttribute("stroke-opacity", "1")
      linkLine.setAttribute("stroke-width", "2.5")
      linkLine.setAttribute("stroke", "#84ff00") // Highlight with lime green on hover
    })

    linkLine.addEventListener("mouseleave", () => {
      linkLine.setAttribute("stroke-opacity", "0.6")
      linkLine.setAttribute("stroke-width", "1.5")
      linkLine.setAttribute("stroke", style.color) // Return to original color
    })

    // Add animated flow effect
    const animate = document.createElementNS("http://www.w3.org/2000/svg", "animate")
    animate.setAttribute("attributeName", "stroke-dashoffset")
    animate.setAttribute("from", "0")
    animate.setAttribute("to", "20")
    animate.setAttribute("dur", "1.5s")
    animate.setAttribute("repeatCount", "indefinite")
    linkLine.appendChild(animate)

    linkGroup.appendChild(linkLine)
    return linkGroup
  }, [])

  // Improved drag handling for smoother node movement
  const handleDragMove = useCallback(
    (event) => {
      if (!isDragging || !draggingNodeId || !dragStartPos) return

      // Get current cursor position
      const clientX = event.clientX || (event.touches && event.touches[0].clientX)
      const clientY = event.clientY || (event.touches && event.touches[0].clientY)

      // Calculate drag distance in screen coordinates
      const deltaX = (clientX - dragStartPos.clientX) / zoom
      const deltaY = (clientY - dragStartPos.clientY) / zoom

      // Find the dragged node
      const draggedNode = nodes.find((n) => n.id === draggingNodeId)
      if (!draggedNode) return

      // Calculate new position for the dragged node with smoother movement
      const newX = dragStartPos.x + deltaX
      const newY = dragStartPos.y + deltaY

      // Performance optimization: Only update the DOM directly during drag
      // instead of re-rendering the entire component
      const nodeElement = svgRef.current?.querySelector(`g[data-id="${draggingNodeId}"]`)
      if (nodeElement) {
        // Update the node position directly in the DOM
        nodeElement.setAttribute("transform", `translate(${newX},${newY})`)

        // Update connected links
        const connectedLinks = svgRef.current?.querySelectorAll(
          `line[data-source="${draggingNodeId}"], line[data-target="${draggingNodeId}"]`,
        )

        connectedLinks.forEach((link) => {
          if (link.getAttribute("data-source") === draggingNodeId) {
            link.setAttribute("x1", newX)
            link.setAttribute("y1", newY)
          }
          if (link.getAttribute("data-target") === draggingNodeId) {
            link.setAttribute("x2", newX)
            link.setAttribute("y2", newY)
          }
        })

        const connectedLinkGroups = svgRef.current?.querySelectorAll(`g.relationship-card[data-relation-type]`)

        connectedLinkGroups.forEach((group) => {
          const linkLine = group.querySelector("line")
          const card = group.querySelector("rect")
          const label = group.querySelector("text")

          // Compute new midpoint between source and target nodes
          const sourceId = linkLine?.getAttribute("data-source")
          const targetId = linkLine?.getAttribute("data-target")

          const source = nodes.find((n) => n.id === sourceId)
          const target = nodes.find((n) => n.id === targetId)
          if (!source || !target) return

          const midX = (source.x + target.x) / 2
          const midY = (source.y + target.y) / 2 - 40 // offset

          if (card) {
            card.setAttribute("x", midX - 100)
            card.setAttribute("y", midY - 40)
          }
          if (label) {
            label.setAttribute("x", midX)
            label.setAttribute("y", midY - 20)
          }
        })

        // Store the new position for state update on drag end
        draggedNode.x = newX
        draggedNode.y = newY
      }
    },
    [isDragging, draggingNodeId, dragStartPos, nodes, zoom],
  )

  // Update handleDragEnd to maintain the free movement
  const handleDragEnd = useCallback(() => {
    if (isDragging && draggingNodeId) {
      console.log("Ending drag for node:", draggingNodeId)

      // Find the dragged node to store its final position
      const draggedNode = nodes.find((node) => node.id === draggingNodeId)
      if (draggedNode) {
        // Update nodes state with the new position
        const updatedNodes = nodes.map((node) => {
          if (node.id === draggingNodeId) {
            return {
              ...node,
              x: draggedNode.x,
              y: draggedNode.y,
              fx: draggedNode.x,
              fy: draggedNode.y,
              vx: 0,
              vy: 0,
            }
          }
          return node
        })

        // Update nodes state once at the end of drag
        setNodes(updatedNodes)

        // Save position in draggedNodes for future resets
        setDraggedNodes((prev) => ({
          ...prev,
          [draggingNodeId]: {
            x: draggedNode.x,
            y: draggedNode.y,
          },
        }))
      }
    }

    // Reset drag state
    setIsDragging(false)
    setDraggingNodeId(null)
    setDragStartPos(null)
  }, [isDragging, draggingNodeId, nodes])

  // Handle node selection
  const handleNodeClick = useCallback(
    (node) => {
      console.log("🧠 Node selected in graph:", node)
      
      if (!node || !node.id) {
        console.error("Invalid node data in handleNodeClick:", node)
        return
      }
      
      setSelectedNodeId(node.id)
      
      // Find the complete node data from the nodes array
      const completeNode = nodes.find(n => n.id === node.id)
      
      if (!completeNode) {
        console.warn("Node not found in nodes array:", node.id)
      }
      
      // Use the complete node data if available, otherwise use the provided node
      const nodeToPass = completeNode || node
      
      console.log("Passing node data to onSelectNode:", nodeToPass)
      
      if (onSelectNode) {
        onSelectNode(nodeToPass)
      }
    },
    [onSelectNode, nodes],
  )

  const handleBackgroundClick = useCallback((event) => {
    // Only clear if clicking directly on SVG background (not on a node)
    if (event.target.tagName === "svg") {
      setFocusedNodeId(null)
      setSelectedNodeId(null)
    }
  }, [])

  // Enhanced node rendering with rectangular nodes and subtle styling
  const createEnhancedNode = useCallback(
    (node, index) => {
      const nodeGroup = document.createElementNS("http://www.w3.org/2000/svg", "g")
      nodeGroup.setAttribute("data-id", node.id)
      nodeGroup.classList.add("node")
      nodeGroup.setAttribute("transform", `translate(${node.x},${node.y})`)

      // Determine if this node is selected
      const isSelected = node.id === selectedNodeId
      const isParent = node.isParent

      // Create glow filter if it doesn't exist
      const defs =
        svgRef.current.querySelector("defs") ||
        (() => {
          const newDefs = document.createElementNS("http://www.w3.org/2000/svg", "defs")
          svgRef.current.appendChild(newDefs)
          return newDefs
        })()

      if (!defs.querySelector("#glow-effect")) {
        const filter = document.createElementNS("http://www.w3.org/2000/svg", "filter")
        filter.setAttribute("id", "glow-effect")
        filter.setAttribute("x", "-50%")
        filter.setAttribute("y", "-50%")
        filter.setAttribute("width", "200%")
        filter.setAttribute("height", "200%")

        const feGaussianBlur = document.createElementNS("http://www.w3.org/2000/svg", "feGaussianBlur")
        feGaussianBlur.setAttribute("stdDeviation", "3")
        feGaussianBlur.setAttribute("result", "blur")

        const feFlood = document.createElementNS("http://www.w3.org/2000/svg", "feFlood")
        feFlood.setAttribute("flood-color", "#84ff00")
        feFlood.setAttribute("flood-opacity", "0.7")
        feFlood.setAttribute("result", "glow")

        const feComposite = document.createElementNS("http://www.w3.org/2000/svg", "feComposite")
        feComposite.setAttribute("in", "glow")
        feComposite.setAttribute("in2", "blur")
        feComposite.setAttribute("operator", "in")
        feComposite.setAttribute("result", "coloredBlur")

        const feMerge = document.createElementNS("http://www.w3.org/2000/svg", "feMerge")

        const feMergeNode1 = document.createElementNS("http://www.w3.org/2000/svg", "feMergeNode")
        feMergeNode1.setAttribute("in", "coloredBlur")

        const feMergeNode2 = document.createElementNS("http://www.w3.org/2000/svg", "feMergeNode")
        feMergeNode2.setAttribute("in", "SourceGraphic")

        feMerge.appendChild(feMergeNode1)
        feMerge.appendChild(feMergeNode2)

        filter.appendChild(feGaussianBlur)
        filter.appendChild(feFlood)
        filter.appendChild(feComposite)
        filter.appendChild(feMerge)

        defs.appendChild(filter)
      }

      // Node background with rectangular shape
      const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect")
      const width = 160
      const height = 80

      rect.setAttribute("x", -width / 2)
      rect.setAttribute("y", -height / 2)
      rect.setAttribute("width", width)
      rect.setAttribute("height", height)
      rect.setAttribute("rx", "8")
      rect.setAttribute("ry", "8")
      rect.setAttribute("fill", isParent ? "#1a1a1a" : "#141414")
      rect.setAttribute("stroke", isSelected ? "#84ff00" : "#444444")
      rect.setAttribute("stroke-width", isSelected ? "2" : "1")

      if (isSelected) {
        rect.setAttribute("filter", "url(#glow-effect)")
      }

      nodeGroup.appendChild(rect)

      // Add relationship indicator
      if (node.relationship?.type) {
        const indicator = document.createElementNS("http://www.w3.org/2000/svg", "rect")
        indicator.setAttribute("x", -width / 2)
        indicator.setAttribute("y", -height / 2 - 5)
        indicator.setAttribute("width", width)
        indicator.setAttribute("height", "5")
        indicator.setAttribute("fill", "#84ff00")
        indicator.setAttribute("opacity", "0.7")
        nodeGroup.appendChild(indicator)
      }

      // Node title with better text styling
      const text = document.createElementNS("http://www.w3.org/2000/svg", "text")
      text.setAttribute("text-anchor", "middle")
      text.setAttribute("y", 5)
      text.setAttribute("fill", "#ffffff")
      text.setAttribute("font-size", isParent ? "12" : "10")
      text.setAttribute("font-weight", isParent ? "bold" : "normal")

      // Truncate long titles
      const title = node.title || node.id || "Unknown"
      const truncatedTitle = title.length > 20 ? title.slice(0, 18) + "..." : title
      text.textContent = truncatedTitle

      nodeGroup.appendChild(text)

      // Add year badge if available
      if (node.year) {
        const yearBadge = document.createElementNS("http://www.w3.org/2000/svg", "g")
        yearBadge.setAttribute("transform", `translate(${width / 2 - 25}, ${-height / 2 + 15})`)

        const badgeRect = document.createElementNS("http://www.w3.org/2000/svg", "rect")
        badgeRect.setAttribute("x", -20)
        badgeRect.setAttribute("y", -10)
        badgeRect.setAttribute("width", 40)
        badgeRect.setAttribute("height", 16)
        badgeRect.setAttribute("rx", 8)
        badgeRect.setAttribute("fill", "#333333")
        badgeRect.setAttribute("stroke", "#555555")
        badgeRect.setAttribute("stroke-width", "1")

        const yearText = document.createElementNS("http://www.w3.org/2000/svg", "text")
        yearText.setAttribute("text-anchor", "middle")
        yearText.setAttribute("y", 3)
        yearText.setAttribute("fill", "#ffffff")
        yearText.setAttribute("font-size", "9")
        yearText.textContent = node.year

        yearBadge.appendChild(badgeRect)
        yearBadge.appendChild(yearText)
        nodeGroup.appendChild(yearBadge)
      }

      // Add hover tooltip
      const tooltipGroup = document.createElementNS("http://www.w3.org/2000/svg", "g")
      tooltipGroup.setAttribute("id", `tooltip-${node.id.replace(/[^a-zA-Z0-9-_]/g, "_")}`)
      tooltipGroup.setAttribute("visibility", "hidden")

      const tooltipRect = document.createElementNS("http://www.w3.org/2000/svg", "rect")
      tooltipRect.setAttribute("x", -100)
      tooltipRect.setAttribute("y", -80)
      tooltipRect.setAttribute("width", 200)
      tooltipRect.setAttribute("height", 30)
      tooltipRect.setAttribute("rx", 5)
      tooltipRect.setAttribute("fill", "#84ff00")
      tooltipRect.setAttribute("fill-opacity", "0.9")

      const tooltipText = document.createElementNS("http://www.w3.org/2000/svg", "text")
      tooltipText.setAttribute("x", 0)
      tooltipText.setAttribute("y", -60)
      tooltipText.setAttribute("text-anchor", "middle")
      tooltipText.setAttribute("fill", "#000000")
      tooltipText.setAttribute("font-size", "12")
      tooltipText.textContent = node.relationship?.type || (node.isParent ? "Parent" : "Citation")

      tooltipGroup.appendChild(tooltipRect)
      tooltipGroup.appendChild(tooltipText)
      nodeGroup.appendChild(tooltipGroup)

      // Add event listeners
      nodeGroup.addEventListener("mouseenter", () => {
        const tooltip = svgRef.current?.querySelector(`#tooltip-${node.id.replace(/[^a-zA-Z0-9-_]/g, "_")}`)
        if (tooltip) tooltip.setAttribute("visibility", "visible")

        // Highlight node on hover
        rect.setAttribute("stroke", "#84ff00")
        rect.setAttribute("stroke-width", "2")

        // Highlight connected links
        const connectedLinks = svgRef.current?.querySelectorAll(
          `line[data-source="${node.id}"], line[data-target="${node.id}"]`,
        )
        connectedLinks.forEach((link) => {
          link.setAttribute("stroke", "#84ff00")
          link.setAttribute("stroke-opacity", "1")
          link.setAttribute("stroke-width", "2")
        })
      })

      nodeGroup.addEventListener("mouseleave", () => {
        const tooltip = svgRef.current?.querySelector(`#tooltip-${node.id.replace(/[^a-zA-Z0-9-_]/g, "_")}`)
        if (tooltip) tooltip.setAttribute("visibility", "hidden")

        // Reset node styling unless selected
        if (node.id !== selectedNodeId) {
          rect.setAttribute("stroke", "#444444")
          rect.setAttribute("stroke-width", "1")
        }

        // Reset connected links
        const connectedLinks = svgRef.current?.querySelectorAll(
          `line[data-source="${node.id}"], line[data-target="${node.id}"]`,
        )
        connectedLinks.forEach((link) => {
          const sourceId = link.getAttribute("data-source")
          const targetId = link.getAttribute("data-target")
          const relatedLink = links.find(
            (l) =>
              (l.source.id === sourceId || l.source === sourceId) &&
              (l.target.id === targetId || l.target === targetId),
          )

          if (relatedLink) {
            const relType = relatedLink.relationship?.type || relatedLink.type || "background"
            const relationshipStyles = {
              methodology: { color: "#666666" },
              background: { color: "#555555" },
              improvement: { color: "#777777" },
              application: { color: "#666666" },
              validation: { color: "#555555" },
              comparison: { color: "#777777" },
              critique: { color: "#666666" },
            }
            const style = relationshipStyles[relType] || relationshipStyles.background

            if (sourceId !== selectedNodeId && targetId !== selectedNodeId) {
              link.setAttribute("stroke", style.color)
              link.setAttribute("stroke-opacity", "0.6")
              link.setAttribute("stroke-width", "1.5")
            }
          }
        })
      })

      nodeGroup.addEventListener("mousedown", (e) => handleDragStart(e, node.id))
      nodeGroup.addEventListener("touchstart", (e) => handleDragStart(e, node.id))
      nodeGroup.addEventListener("click", () => handleNodeClick(node))

      return nodeGroup
    },
    [handleDragStart, handleNodeClick, selectedNodeId, links],
  )

  // Render nodes and links
  const renderNodes = useCallback(() => {
    if (!svgRef.current || !nodes || nodes.length === 0) {
      console.warn("⚠️ SVG not ready or no nodes to render", { svgRef, nodes })
      return
    }

    console.log("🖼️ Starting renderNodes with", nodes.length, "nodes")

    const svg = svgRef.current

    // --- Clear SVG while preserving defs ---
    const existingDefs = svg.querySelector("defs")
    while (svg.firstChild) svg.removeChild(svg.firstChild)
    if (existingDefs) svg.appendChild(existingDefs)

    const graphGroup = document.createElementNS("http://www.w3.org/2000/svg", "g")

    // --- LINKS ---
    const linksGroup = document.createElementNS("http://www.w3.org/2000/svg", "g")
    linksGroup.classList.add("links")

    links.forEach((link) => {
      const source = nodes.find((n) => n.id === (link.source.id || link.source))
      const target = nodes.find((n) => n.id === (link.target.id || link.target))
      if (source && target) {
        const semanticLink = createSemanticLink(source, target, link)
        linksGroup.appendChild(semanticLink)
      } else {
        console.warn("🔗 Link missing source/target:", link)
      }
    })

    graphGroup.appendChild(linksGroup)

    // --- NODES ---
    const nodesGroup = document.createElementNS("http://www.w3.org/2000/svg", "g")
    nodesGroup.classList.add("nodes")

    nodes.forEach((node, index) => {
      console.log(`🧠 Rendering node ${index + 1}/${nodes.length}`, node.title || node.id, node)
      const nodeElement = createEnhancedNode(node, index)
      nodesGroup.appendChild(nodeElement)
    })

    graphGroup.appendChild(nodesGroup)
    svg.appendChild(graphGroup)

    console.log("✅ Finished rendering all nodes and links")
  }, [nodes, links, createSemanticLink, createEnhancedNode])

  // Store the render function in the ref OUTSIDE the function definition
  useEffect(() => {
    renderNodesRef.current = renderNodes
  }, [renderNodes])

  // Add a function to reset the graph layout
  const resetGraph = useCallback(() => {
    console.log("Resetting graph layout")

    // Clear any fixed positions and draggedNodes state
    setDraggedNodes({})

    // Reset the initialization flag to force re-positioning
    initializedRef.current = false

    // Create a deep copy of nodes to avoid direct mutation
    const resetNodes = nodes.map((node) => ({
      ...node,
      // Remove positions to allow re-positioning
      x: undefined,
      y: undefined,
      fx: undefined,
      fy: undefined,
    }))

    // Pre-position nodes in a circular layout before updating state
    const radius = Math.min(width, height) * 0.35

    // Find parent node
    const parentNode = resetNodes.find((node) => node.isParent)

    // Position parent in center
    if (parentNode) {
      parentNode.x = width / 2
      parentNode.y = height / 2
      parentNode.fx = width / 2
      parentNode.fy = height / 2
    }

    // Position children in a circle
    const childNodes = resetNodes.filter((node) => !node.isParent)
    if (childNodes.length > 0) {
      childNodes.forEach((node, index) => {
        const angle = (2 * Math.PI * index) / childNodes.length
        node.x = width / 2 + radius * Math.cos(angle)
        node.y = height / 2 + radius * Math.sin(angle)
        node.fx = node.x
        node.fy = node.y
      })
    }

    // Update nodes state with pre-positioned nodes
    setNodes(resetNodes)

    // Mark as initialized since we've already positioned the nodes
    initializedRef.current = true

    // If force graph exists, restart it briefly to establish positions then stop
    if (forceGraph) {
      console.log("Restarting force simulation after reset")
      forceGraph.restart()

      // Render immediately with the new positions
      if (renderNodesRef.current) {
        renderNodesRef.current()
      }

      // Stop after a short delay to ensure everything is stable
      setTimeout(() => {
        if (forceGraph.simulation) {
          forceGraph.simulation.stop()
        }
      }, 50)
    }
  }, [nodes, forceGraph, width, height])

  // Setup force graph with D3
  const setupForceGraph = useCallback(() => {
    try {
      if (!svgRef.current || !nodes.length) return null

      console.log("Setting up D3 force simulation with draggable nodes")

      // Create a new force simulation with NO forces that cause movement
      const simulation = d3
        .forceSimulation(nodes)
        .force(
          "link",
          d3
            .forceLink(links)
            .id((d) => d.id)
            .distance(200),
        )
        // Remove all forces that cause movement
        .force("charge", null)
        .force("center", null)
        .force("collision", null)
        .alphaDecay(1) // Immediate cooling
        .alphaMin(0.001)

      const radius = Math.min(width, height) / 2.5
      const angleStep = (2 * Math.PI) / nodes.length

      // Don't fix nodes in place - allow them to be dragged
      nodes.forEach((node, i) => {
        // Only set initial positions if they're not already set
        if (typeof node.x !== "number" || typeof node.y !== "number") {
          const angle = i * angleStep
          node.x = width / 2 + radius * Math.cos(angle)
          node.y = height / 2 + radius * Math.sin(angle)
        }

        const simNode = simulation.nodes().find((n) => n.id === node.id)
        if (simNode) {
          // Zero out velocities but don't fix positions
          simNode.vx = 0
          simNode.vy = 0

          // Update position if we set it above
          if (typeof node.x === "number" && typeof node.y === "number") {
            simNode.x = node.x
            simNode.y = node.y
          }
        }
      })

      // Create a force graph object with methods
      const forceGraph = {
        simulation,

        // Method to restart the simulation (with no movement)
        restart: () => {
          simulation.nodes().forEach((node) => {
            // Zero velocities but don't fix positions
            node.vx = 0
            node.vy = 0
          })

          // Zero alpha to prevent movement
          simulation.alpha(0).restart()
          simulation.stop()
        },

        // Method to stop the simulation
        stop: () => {
          simulation.stop()
        },

        // Method to update node positions
        updateNodePositions: () => {
          // This will be called on each tick
          simulation.on("tick", () => {
            // Keep velocities at zero
            simulation.nodes().forEach((node) => {
              node.vx = 0
              node.vy = 0
            })

            if (renderNodesRef.current) {
              renderNodesRef.current()
            }
          })
        },
      }

      // Start the simulation (it will immediately stop)
      forceGraph.updateNodePositions()

      // Stop the simulation to prevent any movement
      simulation.stop()

      return forceGraph
    } catch (error) {
      console.error("Error setting up force graph:", error)
      return null
    }
  }, [nodes, links, width, height])

  // Position nodes initially in a circular layout
  const positionNodesInitially = useCallback(() => {
    if (!nodes || nodes.length === 0) {
      console.log("Cannot position nodes - no nodes available")
      return
    }

    // Skip if already positioned
    if (initializedRef.current) {
      console.log("Nodes already positioned, skipping")
      return
    }

    console.log("Positioning nodes in a circular layout")

    try {
      // Deep copy nodes to avoid direct state mutation
      const newNodes = [...nodes]

      // Find parent node
      const parentNode = newNodes.find((node) => node.isParent)

      // Position parent node in center
      if (parentNode) {
        const parentIndex = newNodes.findIndex((n) => n.id === parentNode.id)
        if (parentIndex >= 0) {
          newNodes[parentIndex] = {
            ...newNodes[parentIndex],
            x: width / 2,
            y: height / 2,
            // Fix position initially
            fx: width / 2,
            fy: height / 2,
            vx: 0,
            vy: 0,
          }
        }
      }

      // Filter child nodes
      const childNodes = newNodes.filter((node) => !node.isParent)

      if (childNodes.length > 0) {
        // Calculate a good radius for the circle based on the number of nodes
        const radius = Math.min(width, height) * 0.35 // Use 35% of the smaller dimension

        // Position child nodes in a circle around the parent
        childNodes.forEach((child, index) => {
          // Calculate angle for this node (distribute evenly around the circle)
          const angle = (2 * Math.PI * index) / childNodes.length

          // Calculate position using trigonometry
          const nodeX = width / 2 + radius * Math.cos(angle)
          const nodeY = height / 2 + radius * Math.sin(angle)

          // Update node position
          const nodeIndex = newNodes.findIndex((n) => n.id === child.id)
          if (nodeIndex >= 0) {
            newNodes[nodeIndex] = {
              ...newNodes[nodeIndex],
              x: nodeX,
              y: nodeY,
              // Fix position initially
              fx: nodeX,
              fy: nodeY,
              vx: 0,
              vy: 0,
            }
          }
        })
      }

      // Update nodes state with all positions
      console.log("Updating node positions with circular layout")
      setNodes(newNodes)

      // Mark as initialized
      initializedRef.current = true
    } catch (error) {
      console.error("Error positioning nodes:", error)
    }
  }, [nodes, width, height])

  // Setup force graph and position nodes
  useEffect(() => {
    if (!nodes || nodes.length === 0) return

    console.log("Setting up force graph and positioning nodes")

    // Create a new force graph instance
    const newForceGraph = setupForceGraph()
    if (newForceGraph) {
      setForceGraph(newForceGraph)
      console.log("Force graph created")

      // Position nodes in a grid layout
      positionNodesInitially()

      // Start simulation
      newForceGraph.restart()

      // Force a render after positioning
      setTimeout(() => {
        if (renderNodesRef.current) {
          console.log("Forcing render after positioning")
          renderNodesRef.current()
        }
      }, 100)
    }

    if (!initializedRef.current) {
      console.log("Positioning nodes after enrichment")
      positionNodesInitially()
    }

    // Cleanup function
    return () => {
      if (newForceGraph) {
        console.log("Cleaning up force simulation")
        newForceGraph.stop()
      }
    }
  }, [nodes])

  // Render nodes when they have positions
  useEffect(() => {
    // Only render if we have nodes with positions
    if (nodes && nodes.length > 0 && nodes.some((n) => typeof n.x === "number")) {
      console.log("Nodes have positions, rendering graph")
      if (renderNodesRef.current) {
        renderNodesRef.current()
      }
    }
  }, [nodes])

  // Initial render
  useEffect(() => {
    if (svgRef.current && renderNodesRef.current) {
      console.log("Initial graph render")
      renderNodesRef.current()
    }
  }, [])

  // Add drag event listeners
  useEffect(() => {
    // Only add listeners if currently dragging
    if (isDragging && draggingNodeId) {
      console.log("Adding drag event listeners")

      // Add mouse/touch move and end listeners to window
      window.addEventListener("mousemove", handleDragMove)
      window.addEventListener("mouseup", handleDragEnd)
      window.addEventListener("touchmove", handleDragMove)
      window.addEventListener("touchend", handleDragEnd)

      // Clean up function
      return () => {
        console.log("Removing drag event listeners")
        window.removeEventListener("mousemove", handleDragMove)
        window.removeEventListener("mouseup", handleDragEnd)
        window.removeEventListener("touchmove", handleDragMove)
        window.removeEventListener("touchend", handleDragEnd)
      }
    }
  }, [isDragging, draggingNodeId, handleDragMove, handleDragEnd])

  // Add wheel event for smoother zooming
  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return

    const handleWheel = (event) => {
      event.preventDefault()

      const svgRect = svg.getBoundingClientRect()
      const mouseX = event.clientX - svgRect.left
      const mouseY = event.clientY - svgRect.top

      const zoomFactor = event.deltaY < 0 ? 1.1 : 0.9
      const newZoom = Math.max(0.1, Math.min(5, zoom * zoomFactor))

      if (newZoom !== zoom) {
        const svgX = viewBox.x + mouseX / zoom
        const svgY = viewBox.y + mouseY / zoom

        const newWidth = viewBox.width / zoomFactor
        const newHeight = viewBox.height / zoomFactor

        const newX = svgX - mouseX / newZoom
        const newY = svgY - mouseY / newZoom

        setViewBox({
          x: newX,
          y: newY,
          width: newWidth,
          height: newHeight,
        })

        setZoom(newZoom)
      }
    }

    svg.addEventListener("wheel", handleWheel, { passive: false })

    return () => {
      svg.removeEventListener("wheel", handleWheel)
    }
  }, [zoom, viewBox, width, height])

  // Improve panning for smoother interaction
  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return

    const handleMouseDown = (event) => {
      if (event.button === 0 && !event.target.closest(".node")) {
        setIsPanning(true)
        setPanStart({ x: event.clientX, y: event.clientY })
        svg.style.cursor = "grabbing"
        event.preventDefault()
      }
    }

    const handleMouseMove = (event) => {
      if (isPanning) {
        const deltaX = event.clientX - panStart.x
        const deltaY = event.clientY - panStart.y

        // Scale movement by zoom level for consistent feel
        setViewBox((prev) => ({
          x: prev.x - deltaX / zoom,
          y: prev.y - deltaY / zoom,
          width: prev.width,
          height: prev.height,
        }))

        setPanStart({ x: event.clientX, y: event.clientY })
      }
    }

    const handleMouseUp = () => {
      if (isPanning) {
        setIsPanning(false)
        svg.style.cursor = "grab"
      }
    }

    svg.style.cursor = "grab" // Default cursor for panning
    svg.addEventListener("mousedown", handleMouseDown)
    window.addEventListener("mousemove", handleMouseMove)
    window.addEventListener("mouseup", handleMouseUp)
    window.addEventListener("mouseleave", handleMouseUp)

    return () => {
      svg.removeEventListener("mousedown", handleMouseDown)
      window.removeEventListener("mousemove", handleMouseMove)
      window.removeEventListener("mouseup", handleMouseUp)
      window.removeEventListener("mouseleave", handleMouseUp)
    }
  }, [isPanning, panStart, zoom])

  return (
    <div className="w-full h-full overflow-hidden" ref={containerRef}>
      <div className="flex w-full">
        <div className="flex-1 p-2 flex justify-between items-center">
          <div className="flex items-center space-x-2">
            <Button
              variant="outline"
              size="sm"
              onClick={resetGraph}
              className="flex items-center gap-1 text-xs transition-all duration-300 bg-[#141414] border-gray-600 text-gray-300 hover:bg-gray-800 hover:border-[#84ff00] hover:text-[#84ff00]"
            >
              <RefreshCw className="w-3 h-3" />
              Reset
            </Button>
            <span className="text-xs text-gray-400">{nodes.length} Papers</span>
          </div>
          <div className="flex items-center space-x-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setZoom((prev) => Math.max(0.5, prev - 0.1))}
              className="flex items-center gap-1 transition-all duration-300 bg-[#141414] border-gray-600 text-gray-300 hover:bg-gray-800 hover:border-[#84ff00] hover:text-[#84ff00]"
            >
              <ZoomOut className="w-3 h-3" />
            </Button>
            <span className="text-xs text-gray-400 w-10 text-center">{Math.round(zoom * 100)}%</span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setZoom((prev) => Math.min(2, prev + 0.1))}
              className="flex items-center gap-1 transition-all duration-300 bg-[#141414] border-gray-600 text-gray-300 hover:bg-gray-800 hover:border-[#84ff00] hover:text-[#84ff00]"
            >
              <ZoomIn className="w-3 h-3" />
            </Button>
          </div>
        </div>
      </div>

      {/* Main graph view */}
      <div className="flex h-full">
        <div className="flex-1 relative">
          {loading ? (
            <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2">
              <CircularProgress className="text-gray-400" size={40} />
            </div>
          ) : (
            <svg
              ref={svgRef}
              style={{ userSelect: "none" }}
              className="w-full h-full overflow-visible"
              viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.width / zoom} ${viewBox.height / zoom}`}
              preserveAspectRatio="xMidYMid meet"
              width={width}
              height={height}
              onClick={handleBackgroundClick}
            >
              {/* SVG content will be rendered by renderNodes */}
            </svg>
          )}
        </div>
      </div>
    </div>
  )
}
