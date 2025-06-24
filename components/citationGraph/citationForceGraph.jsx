"use client"

import { useEffect, useRef, useState } from "react"
import * as d3 from "d3"

export default function CitationForceGraph({ data, width = 800, height = 600, onNodeClick }) {
  const svgRef = useRef(null)
  const containerRef = useRef(null)
  const [dimensions, setDimensions] = useState({ width, height })
  const [selectedNodeId, setSelectedNodeId] = useState(null)
  const [tooltip, setTooltip] = useState({ visible: false, x: 0, y: 0, content: null })
  const animationPlayedRef = useRef(false)
  const currentDataIdRef = useRef(null)

  const getRelationshipColor = (relationshipType) => {
    const colors = {
      background: "#4f46e5",    // Indigo
      methodology: "#7c3aed",   // Purple
      comparison: "#f59e0b",    // Amber
      builds_upon: "#10b981",   // Emerald
      critique: "#ef4444",      // Red
      unknown: "#9ca3af",       // Gray
    }
    return colors[relationshipType] || colors.unknown
  }

  // Handle viewport resize
  useEffect(() => {
    if (!containerRef.current) return

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width: newWidth, height: newHeight } = entry.contentRect
        setDimensions({ width: newWidth, height: newHeight })
      }
    })

    resizeObserver.observe(containerRef.current)
    return () => resizeObserver.disconnect()
  }, [])

  useEffect(() => {
    if (!svgRef.current || !data?.nodes.length) return

    // Check if this is new data or just a re-render
    const isNewData = currentDataIdRef.current !== data.id
    if (isNewData) {
      animationPlayedRef.current = false
      currentDataIdRef.current = data.id
    }

    const svg = d3.select(svgRef.current)
    const g = svg.select("g.graph-content")

    // Clear previous elements with smooth exit animation
    g.selectAll("*")
      .transition()
      .duration(300)
      .style("opacity", 0)
      .remove()

    const nodes = data.nodes || []
    const links = data.links || []
    const centerX = dimensions.width / 2
    const centerY = dimensions.height / 2
    
    // Set initial positions for all nodes at center
    nodes.forEach(node => {
      node.x = centerX
      node.y = centerY
    })

    // Create link elements with advanced path animation
    const linkGroup = g.append("g").attr("class", "links")
    const link = linkGroup
      .selectAll("path")
      .data(links)
      .join("path")
      .attr("class", "citation-link")
      .attr("stroke", d => getRelationshipColor(d.type))
      .attr("stroke-width", 2)
      .attr("fill", "none")
      .attr("stroke-opacity", 0)
      .style("filter", "drop-shadow(0 0 3px rgba(163, 230, 53, 0.2))")
      .attr("d", d => `M${centerX},${centerY} L${centerX},${centerY}`) // Start at center

    // Create node elements with sophisticated structure
    const nodeGroup = g.append("g").attr("class", "nodes")
    const node = nodeGroup
      .selectAll("g")
      .data(nodes, d => d.id)
      .join("g")
      .attr("class", "node-group")
      .attr("transform", `translate(${centerX}, ${centerY})`)
      .style("opacity", 0)

    // Enhanced node creation with multiple layers
    node.each(function(d) {
      const nodeElement = d3.select(this)
      const isParent = d.id === data.id

      // Outer glow ring (initially hidden)
      if (isParent) {
        nodeElement.append("circle")
          .attr("class", "outer-glow")
          .attr("r", 0)
          .attr("fill", "none")
          .attr("stroke", "#a3e635")
          .attr("stroke-width", 1)
          .attr("stroke-opacity", 0.3)
      }

      // Relationship indicator ring for children
      if (!isParent) {
        nodeElement.append("circle")
          .attr("class", "relationship-ring")
          .attr("r", 0)
          .attr("fill", "none")
          .attr("stroke", getRelationshipColor(d.relationship?.type))
          .attr("stroke-width", 2)
          .attr("stroke-opacity", 0.8)
      }

      // Main node circle
      const mainCircle = nodeElement.append("circle")
        .attr("class", "main-circle")
        .attr("r", 0)
        .attr("fill", isParent ? "#a3e635" : "#18181b")
        .attr("stroke", isParent ? "#a3e635" : "#6b7280")
        .attr("stroke-width", 2.5)
        .style("cursor", "pointer")
        .style("filter", "drop-shadow(0 0 8px rgba(163, 230, 53, 0.3))")

      // Inner highlight
      nodeElement.append("circle")
        .attr("class", "inner-highlight")
        .attr("r", 0)
        .attr("fill", isParent ? "rgba(163, 230, 53, 0.2)" : "rgba(255, 255, 255, 0.1)")
        .style("pointer-events", "none")

      // Relationship text (hidden initially)
      if (!isParent) {
        nodeElement.append("text")
          .attr("class", "relationship-text")
          .attr("y", -30)
          .attr("text-anchor", "middle")
          .attr("fill", "#ffffff")
          .attr("font-size", "9px")
          .attr("font-weight", "600")
          .attr("letter-spacing", "0.5px")
          .text(d.relationship?.type?.toUpperCase().replace('_', ' ') || "UNKNOWN")
          .style("opacity", 0)
          .style("pointer-events", "none")
      }

      // Add click and drag handlers
      mainCircle
        .on("click", (event, d) => {
          event.stopPropagation()
          setSelectedNodeId(d.id)
          setTooltip({ visible: false, x: 0, y: 0, content: null })
          
          // Enhanced click feedback with ripple effect
          nodeElement.append("circle")
            .attr("class", "click-ripple")
            .attr("r", isParent ? 20 : 15)
            .attr("fill", "none")
            .attr("stroke", "#a3e635")
            .attr("stroke-width", 3)
            .attr("stroke-opacity", 0.8)
            .transition()
            .duration(600)
            .attr("r", isParent ? 40 : 30)
            .attr("stroke-opacity", 0)
            .remove()
          
          if (onNodeClick) {
            const [x, y] = d3.pointer(event, containerRef.current)
            onNodeClick(d, x, y)
          }
        })
        .call(d3.drag()
          .on("start", dragstarted)
          .on("drag", dragged)
          .on("end", dragended))

      // Advanced hover effects
      nodeElement
        .on("mouseover", function(event, d) {
          const isSelected = d.id === selectedNodeId
          
          // Multi-layer hover animation
          d3.select(this).select(".main-circle")
            .transition()
            .duration(250)
            .attr("r", isParent ? 26 : 20)
            .style("filter", "drop-shadow(0 0 15px rgba(163, 230, 53, 0.7))")
          
          d3.select(this).select(".relationship-ring")
            .transition()
            .duration(250)
            .attr("r", 24)
          
          d3.select(this).select(".inner-highlight")
            .transition()
            .duration(250)
            .attr("r", isParent ? 22 : 16)
          
          d3.select(this).select(".outer-glow")
            .transition()
            .duration(250)
            .attr("r", 35)
          
          d3.select(this).select(".relationship-text")
            .transition()
            .duration(200)
            .style("opacity", 1)
          
          // Enhanced tooltip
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
          
          // Animated link emphasis
          link
            .filter(l => l.source.id === d.id || l.target.id === d.id)
            .transition()
            .duration(250)
            .attr("stroke-width", 3)
            .attr("stroke-opacity", 1)
            .style("filter", "drop-shadow(0 0 6px rgba(163, 230, 53, 0.6))")
        })
        .on("mousemove", function(event, d) {
          const rect = containerRef.current.getBoundingClientRect()
          const [mouseX, mouseY] = d3.pointer(event, containerRef.current)
          
          setTooltip(prev => ({
            ...prev,
            x: mouseX + rect.left,
            y: mouseY + rect.top - 10
          }))
        })
        .on("mouseout", function(event, d) {
          const isSelected = d.id === selectedNodeId
          
          // Smooth restore animation
          d3.select(this).select(".main-circle")
            .transition()
            .duration(300)
            .attr("r", isParent ? 22 : 17)
            .style("filter", isSelected ? 
              "drop-shadow(0 0 12px rgba(96, 165, 250, 0.6))" : 
              "drop-shadow(0 0 8px rgba(163, 230, 53, 0.3))")
          
          d3.select(this).select(".relationship-ring")
            .transition()
            .duration(300)
            .attr("r", 20)
          
          d3.select(this).select(".inner-highlight")
            .transition()
            .duration(300)
            .attr("r", isParent ? 18 : 13)
          
          d3.select(this).select(".outer-glow")
            .transition()
            .duration(300)
            .attr("r", 28)
          
          d3.select(this).select(".relationship-text")
            .transition()
            .duration(200)
            .style("opacity", 0)
          
          setTooltip({ visible: false, x: 0, y: 0, content: null })
          
          // Restore links
          link
            .filter(l => l.source.id === d.id || l.target.id === d.id)
            .transition()
            .duration(300)
            .attr("stroke-width", 2)
            .attr("stroke-opacity", 0.7)
            .style("filter", "drop-shadow(0 0 3px rgba(163, 230, 53, 0.2))")
        })
    })

    const shouldAnimate = !animationPlayedRef.current

    // SPECTACULAR ENTRANCE ANIMATION SEQUENCE
    
    // Phase 1: Parent node appears with dramatic entrance (0-800ms)
    const parentNodeElement = node.filter(d => d.id === data.id)
    parentNodeElement
      .style("opacity", 1)
      .select(".main-circle")
      .transition()
      .duration(shouldAnimate ? 600 : 0)
      .ease(d3.easeElasticOut.amplitude(1.2).period(0.4))
      .attr("r", 22)
    
    parentNodeElement.select(".outer-glow")
      .transition()
      .delay(shouldAnimate ? 200 : 0)
      .duration(shouldAnimate ? 400 : 0)
      .attr("r", 28)
    
    parentNodeElement.select(".inner-highlight")
      .transition()
      .delay(shouldAnimate ? 300 : 0)
      .duration(shouldAnimate ? 300 : 0)
      .attr("r", 18)

    // Phase 2: Links animate outward in perfect radial pattern (400-1200ms)
    link
      .transition()
      .delay(shouldAnimate ? 400 : 0)
      .duration(shouldAnimate ? 800 : 0)
      .ease(d3.easeQuadOut)
      .attr("stroke-opacity", 0.7)
      .attrTween("d", function(d, i) {
        const target = nodes.find(n => n.id === d.target)
        if (!target) return null
        
        // Calculate evenly distributed radial positions
        const childNodes = nodes.filter(n => n.id !== data.id)
        const angle = (2 * Math.PI * i) / childNodes.length
        const distance = isMobile() ? 120 : 160
        const finalX = centerX + Math.cos(angle) * distance
        const finalY = centerY + Math.sin(angle) * distance
        
        // Store final position for force simulation
        target.x = finalX
        target.y = finalY
        target.fx = finalX // Fix position initially
        target.fy = finalY
        
        return d3.interpolate(
          `M${centerX},${centerY} L${centerX},${centerY}`,
          `M${centerX},${centerY} L${finalX},${finalY}`
        )
      })

    // Phase 3: Child nodes cascade in with staggered organic animation (800-1600ms)
    const childNodes = node.filter(d => d.id !== data.id)
    childNodes
      .transition()
      .delay((d, i) => shouldAnimate ? 800 + i * 100 : 0) // Staggered appearance
      .duration(shouldAnimate ? 500 : 0)
      .ease(d3.easeBackOut.overshoot(1.4))
      .style("opacity", 1)
      .attrTween("transform", function(d) {
        const target = nodes.find(n => n.id === d.id)
        if (!target) return null
        
        return d3.interpolate(
          `translate(${centerX}, ${centerY}) scale(0)`,
          `translate(${target.x}, ${target.y}) scale(1)`
        )
      })

    // Phase 4: Child node elements grow with organic timing (1000-1800ms)
    childNodes.selectAll(".main-circle")
      .transition()
      .delay((d, i) => shouldAnimate ? 1000 + i * 80 : 0)
      .duration(shouldAnimate ? 400 : 0)
      .ease(d3.easeElasticOut.amplitude(1.1).period(0.3))
      .attr("r", 17)

    childNodes.selectAll(".relationship-ring")
      .transition()
      .delay((d, i) => shouldAnimate ? 1100 + i * 80 : 0)
      .duration(shouldAnimate ? 300 : 0)
      .attr("r", 20)

    childNodes.selectAll(".inner-highlight")
      .transition()
      .delay((d, i) => shouldAnimate ? 1150 + i * 80 : 0)
      .duration(shouldAnimate ? 250 : 0)
      .attr("r", 13)

    // Phase 5: Final polish with subtle pulsing animation (1800ms+)
    if (shouldAnimate) {
      setTimeout(() => {
        parentNodeElement.select(".outer-glow")
          .transition()
          .duration(2000)
          .ease(d3.easeSinInOut)
          .attr("stroke-opacity", 0.6)
          .transition()
          .duration(2000)
          .ease(d3.easeSinInOut)
          .attr("stroke-opacity", 0.3)
          .on("end", function repeat() {
            d3.select(this)
              .transition()
              .duration(2000)
              .ease(d3.easeSinInOut)
              .attr("stroke-opacity", 0.6)
              .transition()
              .duration(2000)
              .ease(d3.easeSinInOut)
              .attr("stroke-opacity", 0.3)
              .on("end", repeat)
          })
      }, 1800)
    }

    // Centered force simulation with radial stability
    const simulation = d3.forceSimulation(nodes)
      .force("link", d3.forceLink(links).id(d => d.id)
        .distance(isMobile() ? 120 : 160)
        .strength(0.8))
      .force("charge", d3.forceManyBody()
        .strength(isMobile() ? -200 : -300)
        .distanceMax(200))
      .force("center", d3.forceCenter(centerX, centerY).strength(0.3))
      .force("collision", d3.forceCollide().radius(25).strength(0.5))
      .alphaDecay(0.01) // Faster settling
      .velocityDecay(0.4) // More damping for stability
      .alpha(0.1) // Lower energy for gentle positioning
      .on("tick", ticked)

    // Ensure parent node stays centered
    const rootNode = nodes.find(n => n.id === data.id)
    if (rootNode) {
      rootNode.fx = centerX
      rootNode.fy = centerY
    }

    // Delay simulation start until after entrance animation
    simulation.stop()
    if (shouldAnimate) {
      setTimeout(() => {
        // Release child node fixed positions for natural settling
        nodes.forEach(n => {
          if (n.id !== data.id) {
            n.fx = null
            n.fy = null
          }
        })
        simulation.restart()
      }, 1800)
    } else {
        nodes.forEach(n => {
          if (n.id !== data.id) {
            n.fx = null
            n.fy = null
          }
        })
        simulation.restart()
    }

    function ticked() {
      // Update links with clean straight lines
      link.attr("d", d => {
        return `M${d.source.x},${d.source.y} L${d.target.x},${d.target.y}`
      })

      // Update node positions
      node.attr("transform", d => `translate(${d.x},${d.y})`)
    }

    function dragstarted(event, d) {
      if (!event.active) simulation.alphaTarget(0.3).restart()
      d.fx = d.x
      d.fy = d.y
      
      setTooltip({ visible: false, x: 0, y: 0, content: null })
      
      const nodeGroup = d3.select(event.sourceEvent.target.parentNode)
      nodeGroup.raise()
      
      // Dramatic drag feedback with ripple effect
      nodeGroup.append("circle")
        .attr("class", "drag-ripple")
        .attr("r", d.id === data.id ? 22 : 17)
        .attr("fill", "none")
        .attr("stroke", "#ffffff")
        .attr("stroke-width", 3)
        .attr("stroke-opacity", 0.8)
        .transition()
        .duration(800)
        .ease(d3.easeQuadOut)
        .attr("r", 60)
        .attr("stroke-opacity", 0)
        .remove()
      
      // Enhanced node appearance during drag
      nodeGroup.select(".main-circle")
        .transition()
        .duration(200)
        .attr("stroke", "#ffffff")
        .attr("stroke-width", 4)
        .style("filter", "drop-shadow(0 0 20px rgba(255, 255, 255, 1))")
      
      // Emphasize connected links with wave effect
      link
        .filter(l => l.source.id === d.id || l.target.id === d.id)
        .transition()
        .duration(200)
        .attr("stroke-width", 4)
        .attr("stroke-opacity", 1)
        .style("filter", "drop-shadow(0 0 8px rgba(163, 230, 53, 0.8))")
    }

    function dragged(event, d) {
      d.fx = d.x = event.x
      d.fy = d.y = event.y
      
      // Add subtle trail effect during drag
      const nodeGroup = d3.select(event.sourceEvent.target.parentNode)
      nodeGroup.append("circle")
        .attr("class", "drag-trail")
        .attr("r", d.id === data.id ? 22 : 17)
        .attr("fill", d.id === data.id ? "#a3e635" : "#60a5fa")
        .attr("fill-opacity", 0.3)
        .transition()
        .duration(300)
        .attr("r", 0)
        .attr("fill-opacity", 0)
        .remove()
    }

    function dragended(event, d) {
      if (!event.active) simulation.alphaTarget(0.1)
      // Keep node in its new position
      
      const isParent = d.id === data.id
      const isSelected = d.id === selectedNodeId
      const nodeGroup = d3.select(event.sourceEvent.target.parentNode)
      
      // Elegant restoration with bounce effect
      nodeGroup.select(".main-circle")
        .transition()
        .duration(400)
        .ease(d3.easeElasticOut.amplitude(1.1).period(0.3))
        .attr("stroke", isParent ? "#a3e635" : "#6b7280")
        .attr("stroke-width", 2.5)
        .style("filter", isSelected ? 
          "drop-shadow(0 0 12px rgba(96, 165, 250, 0.6))" : 
          "drop-shadow(0 0 8px rgba(163, 230, 53, 0.3))")
      
      // Gentle link restoration
      link
        .filter(l => l.source.id === d.id || l.target.id === d.id)
        .transition()
        .duration(400)
        .attr("stroke-width", 2)
        .attr("stroke-opacity", 0.7)
        .style("filter", "drop-shadow(0 0 3px rgba(163, 230, 53, 0.2))")
    }

    function isMobile() {
      return dimensions.width < 600;
    }

    animationPlayedRef.current = true
  }, [data, dimensions.width, dimensions.height, onNodeClick])

  return (
    <div ref={containerRef} className="w-full h-full relative" style={{ background: "#1e1e1e" }}>
      <style>{`
        @keyframes organicPulse {
          0%, 100% { 
            transform: scale(1);
            filter: drop-shadow(0 0 10px rgba(163, 230, 53, 0.3));
          }
          50% { 
            transform: scale(1.05);
            filter: drop-shadow(0 0 20px rgba(163, 230, 53, 0.6));
          }
        }
        
        @keyframes shimmer {
          0% { stroke-dashoffset: 0; }
          100% { stroke-dashoffset: 20; }
        }
        
        @keyframes breathe {
          0%, 100% { opacity: 0.3; }
          50% { opacity: 0.8; }
        }
        
        .node-group {
          transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
        }
        
        .citation-link {
          stroke-dasharray: 5, 5;
          animation: shimmer 3s linear infinite;
          transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
        }
        
        .main-circle {
          transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
        }
        
        .outer-glow {
          animation: breathe 4s ease-in-out infinite;
        }
        
        .citation-tooltip {
          transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
          transform: translateY(-10px);
          backdrop-filter: blur(10px);
          border: 1px solid rgba(163, 230, 53, 0.2);
        }
        
        .drag-ripple, .click-ripple {
          pointer-events: none;
        }
        
        .drag-trail {
          pointer-events: none;
          mix-blend-mode: screen;
        }
        
        .relationship-text {
          text-shadow: 0 0 10px rgba(163, 230, 53, 0.5);
          font-family: 'SF Mono', 'Monaco', 'Inconsolata', monospace;
        }
      `}</style>
      <svg 
        ref={svgRef} 
        width="100%" 
        height="100%" 
        viewBox={`0 0 ${dimensions.width} ${dimensions.height}`}
        preserveAspectRatio="xMidYMid meet"
        style={{ maxWidth: '100%', maxHeight: '100%' }}
        onClick={() => {
          setSelectedNodeId(null)
          setTooltip({ visible: false, x: 0, y: 0, content: null })
        }}
      >
        <defs>
          <radialGradient id="hover-gradient" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#a3e635" />
            <stop offset="100%" stopColor="#60a5fa" />
          </radialGradient>
          <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur result="coloredBlur" stdDeviation="3"/>
            <feMerge> 
              <feMergeNode in="coloredBlur"/>
              <feMergeNode in="SourceGraphic"/>
            </feMerge>
          </filter>
        </defs>
        <g className="graph-content" />
      </svg>
      
      {/* Enhanced Tooltip */}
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
            <div className="text-gray-300 text-xs mb-1">
              {tooltip.content.authors}
            </div>
          )}
          <div className="flex items-center gap-2 text-xs text-gray-400">
            {tooltip.content.year && <span>{tooltip.content.year}</span>}
            {tooltip.content.citations !== undefined && (
              <span>• {tooltip.content.citations} citations</span>
            )}
          </div>
          {tooltip.content.relationship && (
            <div className="text-xs text-[#a3e635] mt-1 capitalize">
              {tooltip.content.relationship.replace('_', ' ')}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
