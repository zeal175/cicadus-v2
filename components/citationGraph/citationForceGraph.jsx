"use client"

import { useEffect, useRef, useState, useCallback, useMemo } from "react"
import * as d3 from "d3"

export default function CitationForceGraph({ data, width = 800, height = 600, onNodeClick, zoomLevel = 100 }) {
  const svgRef = useRef(null)
  const containerRef = useRef(null)
  const simulationRef = useRef(null)
  const [dimensions, setDimensions] = useState({ width, height })
  const [selectedNodeId, setSelectedNodeId] = useState(null)
  const [tooltip, setTooltip] = useState({ visible: false, x: 0, y: 0, content: null })
  const animationPlayedRef = useRef(false)
  const currentDataIdRef = useRef(null)
  const dragStartRef = useRef(null)

  // Memoize relationship colors for better performance
  const relationshipColors = useMemo(() => ({
    background: "#3b82f6",    // Blue - foundational/background knowledge
    methodology: "#8b5cf6",   // Purple - methodological approaches
    comparison: "#f59e0b",    // Amber - comparative analysis
    builds_upon: "#10b981",   // Emerald - builds upon/extends
    critique: "#ef4444",      // Red - criticism/disagreement
    application: "#84cc16",   // Lime - practical applications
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
    
    // Simplified drag feedback
    nodeGroup.select(".main-circle")
      .style("stroke", "#ffffff")
      .style("stroke-width", "3px")
  }, [])

  const dragged = useCallback((event, d) => {
    d.fx = d.x = event.x
    d.fy = d.y = event.y
    
    // No visual trail effects during drag for better performance
  }, [])

  const dragended = useCallback((event, d) => {
    if (!event.active && simulationRef.current) {
      simulationRef.current.alphaTarget(0.05) // Lower target for quicker settling
    }
    
    const isParent = d.id === data?.id
    const nodeGroup = d3.select(event.sourceEvent.target.parentNode)
    
    // Quick restoration with correct relationship-based colors
    const borderColor = isParent 
      ? "#a3e635" 
      : getRelationshipColor(d.relationship?.type || "unknown")
    
    nodeGroup.select(".main-circle")
      .style("stroke", borderColor)
      .style("stroke-width", isParent ? "2px" : "4px")
    
    dragStartRef.current = null
  }, [data?.id, getRelationshipColor])

  const ticked = useCallback(() => {
    if (!svgRef.current) return
    
    const svg = d3.select(svgRef.current)
    const g = svg.select("g.graph-content")
    
    // Optimized position updates
    g.selectAll(".citation-link")
      .attr("d", d => `M${d.source.x},${d.source.y} L${d.target.x},${d.target.y}`)
    
    g.selectAll(".node-group")
      .attr("transform", d => `translate(${d.x},${d.y})`)
  }, [])

  useEffect(() => {
    if (!svgRef.current || !data?.nodes?.length) return

    // Check if this is new data
    const isNewData = currentDataIdRef.current !== data.id
    if (isNewData) {
      animationPlayedRef.current = false
      currentDataIdRef.current = data.id
    }

    const svg = d3.select(svgRef.current)
    let g = svg.select("g.graph-content")
    
    if (g.empty()) {
      g = svg.append("g").attr("class", "graph-content")
    }

    // Clear previous elements efficiently
    g.selectAll("*").remove()

    const nodes = [...data.nodes] // Create a copy to avoid mutation
    const links = [...data.links]
    const centerX = dimensions.width / 2
    const centerY = dimensions.height / 2
    
    // Set initial positions
    nodes.forEach(node => {
      if (!node.x) node.x = centerX
      if (!node.y) node.y = centerY
    })

    // Create simplified link elements
    const linkGroup = g.append("g").attr("class", "links")
    const link = linkGroup
      .selectAll("path")
      .data(links)
      .join("path")
      .attr("class", "citation-link")
      .attr("stroke", d => getRelationshipColor(d.type))
      .attr("stroke-width", 2)
      .attr("fill", "none")
      .attr("stroke-opacity", 0.7)
      .attr("d", d => `M${centerX},${centerY} L${centerX},${centerY}`)

    // Create simplified node elements
    const nodeGroup = g.append("g").attr("class", "nodes")
    const node = nodeGroup
      .selectAll("g")
      .data(nodes, d => d.id)
      .join("g")
      .attr("class", "node-group")
      .attr("transform", `translate(${centerX}, ${centerY})`)

    // Simplified node structure for better performance
    node.each(function(d) {
      const nodeElement = d3.select(this)
      const isParent = d.id === data.id

      // Main node circle with relationship-based border color
      const relationshipType = d.relationship?.type || "unknown"
      const borderColor = isParent 
        ? "#a3e635" 
        : getRelationshipColor(relationshipType)
      
      // Debug logging to check relationship types
      if (!isParent) {
        console.log(`Node "${d.title}" has relationship type: "${relationshipType}" -> color: ${borderColor}`)
      }
      
      const mainCircle = nodeElement.append("circle")
        .attr("class", "main-circle")
        .attr("r", isParent ? 22 : 17)
        .attr("fill", isParent ? "#a3e635" : "#18181b")
        .attr("stroke", borderColor)
        .attr("stroke-width", isParent ? 2 : 4) // Thicker border for child nodes to show relationship color clearly
        .style("cursor", "pointer")

      // Relationship indicator for children
      if (!isParent && d.relationship?.type) {
        nodeElement.append("circle")
          .attr("class", "relationship-ring")
          .attr("r", 20)
          .attr("fill", "none")
          .attr("stroke", getRelationshipColor(d.relationship.type))
          .attr("stroke-width", 1)
          .attr("stroke-opacity", 0.6)
      }

      // Simplified event handlers
      mainCircle
        .on("click", (event, d) => {
          event.stopPropagation()
          setSelectedNodeId(d.id)
          setTooltip({ visible: false, x: 0, y: 0, content: null })
          
          if (onNodeClick) {
            const [x, y] = d3.pointer(event, containerRef.current)
            onNodeClick(d, x, y)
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
              authors: d.authors?.slice(0, 2).join(", ") + (d.authors?.length > 2 ? "..." : ""),
              year: d.year,
              citations: d.citations,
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
      // Simple fade-in for nodes
      node
        .style("opacity", 0)
        .transition()
        .duration(500)
        .delay((d, i) => i * 50)
        .style("opacity", 1)
      
      // Simple link animation
      link
        .attr("stroke-opacity", 0)
        .transition()
        .duration(800)
        .delay(200)
        .attr("stroke-opacity", 0.7)
    }

    // Calculate zoom-adjusted parameters
    const zoomFactor = zoomLevel / 100
    const baseDistance = dimensions.width < 600 ? 100 : 140
    const adjustedDistance = baseDistance * (1 + (1 - zoomFactor) * 0.5) // Increase distance when zoomed out
    const adjustedCharge = -250 * (1 + (1 - zoomFactor) * 0.3) // Increase repulsion when zoomed out
    const adjustedCollisionRadius = 30 * (1 + (1 - zoomFactor) * 0.2) // Increase collision radius when zoomed out

    // Optimized force simulation
    const simulation = d3.forceSimulation(nodes)
      .force("link", d3.forceLink(links).id(d => d.id)
        .distance(adjustedDistance)
        .strength(0.6))
      .force("charge", d3.forceManyBody()
        .strength(adjustedCharge)
        .distanceMax(150 * (1 + (1 - zoomFactor) * 0.3)))
      .force("center", d3.forceCenter(centerX, centerY).strength(0.3))
      .force("collision", d3.forceCollide().radius(adjustedCollisionRadius).strength(0.7))
      .alphaDecay(0.02) // Faster settling
      .velocityDecay(0.5) // More damping
      .alpha(0.3)
      .on("tick", ticked)

    simulationRef.current = simulation

    // Keep parent node centered
    const rootNode = nodes.find(n => n.id === data.id)
    if (rootNode) {
      rootNode.fx = centerX
      rootNode.fy = centerY
    }

    // Start simulation immediately for better responsiveness
    if (shouldAnimate) {
      simulation.alpha(0.1) // Lower initial energy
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
  }, [data, dimensions.width, dimensions.height, onNodeClick, getRelationshipColor, dragstarted, dragged, dragended, ticked, zoomLevel])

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
          transition: stroke 0.2s ease, stroke-width 0.2s ease;
        }
        
        .citation-tooltip {
          transition: all 0.15s ease;
          backdrop-filter: blur(8px);
          border: 1px solid rgba(163, 230, 53, 0.2);
        }
      `}</style>
      
      <svg 
        ref={svgRef} 
        width="100%" 
        height="100%" 
        viewBox={`0 0 ${dimensions.width} ${dimensions.height}`}
        preserveAspectRatio="xMidYMid meet"
        onClick={() => {
          setSelectedNodeId(null)
          setTooltip({ visible: false, x: 0, y: 0, content: null })
        }}
      />
      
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
