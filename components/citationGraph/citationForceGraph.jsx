"use client"

import { useEffect, useRef } from "react"
import * as d3 from "d3"

export default function CitationForceGraph({ data, width = 800, height = 600, onNodeClick }) {
  const svgRef = useRef(null)
  const containerRef = useRef(null)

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

  useEffect(() => {
    if (!svgRef.current || !data?.nodes.length) return

    const svg = d3.select(svgRef.current)
    const g = svg.select("g.graph-content")

    // Clear previous elements
    g.selectAll("*").remove()

    const nodes = data.nodes || []
    const links = data.links || []

    // Links
    const link = g.append("g")
      .attr("class", "links")
      .selectAll("line")
      .data(links)
      .join("line")
      .attr("stroke", d => getRelationshipColor(d.type))
      .attr("stroke-opacity", 0)
      .attr("stroke-width", 1.5)

    // Fade in links
    link.transition()
      .duration(1200)
      .attr("stroke-opacity", 0.6);

    // Nodes
    const node = g.append("g")
      .attr("class", "nodes")
      .selectAll("g")
      .data(nodes, d => d.id)
      .join("g")
      .attr("class", "node-group")
      .attr("transform", `translate(${width / 2}, ${height / 2})`)
      .style("opacity", 0)
      
    // Fade in as they move to position
    node.transition()
      .duration(1200)
      .style("opacity", 1);

    node.each(function(d) {
      const nodeGroup = d3.select(this)
      const isParent = d.id === data.id

      // Relationship ring for children
      if (!isParent) {
        nodeGroup.append("circle")
          .attr("class", "relationship-ring")
          .attr("r", 18)
          .attr("fill", "none")
          .attr("stroke", getRelationshipColor(d.relationship?.type))
          .attr("stroke-width", 3)
          .attr("stroke-opacity", d.relationship?.type === "unknown" ? 0.3 : 0.9)
      }

      // Pulsing ring for parent
      if (isParent) {
        nodeGroup.append("circle")
          .attr("class", "pulse-ring")
          .attr("r", 20)
          .attr("fill", "none")
          .attr("stroke", "#a3e635")
      }

      // Main circle
      const mainCircle = nodeGroup.append("circle")
        .attr("class", "main-circle")
        .attr("r", isParent ? 20 : 15)
        .attr("fill", isParent ? "#a3e635" : "#18181b")
        .attr("stroke", isParent ? "#a3e635" : "#6b7280")
        .attr("stroke-width", 2.5)
        .style("cursor", "pointer")
        .on("click", (event, d) => {
          if (onNodeClick) {
            const [x, y] = d3.pointer(event, containerRef.current)
            onNodeClick(d, x, y)
          }
        })
        .call(d3.drag()
            .on("start", dragstarted)
            .on("drag", dragged)
            .on("end", dragended));

      // Hidden relationship text
      if (!isParent) {
        nodeGroup.append("text")
          .attr("class", "relationship-text")
          .attr("y", -25)
          .attr("text-anchor", "middle")
          .attr("fill", "#ffffff")
          .attr("font-size", "10px")
          .attr("font-weight", "600")
          .text(d.relationship?.type?.toUpperCase() || "UNKNOWN")
          .style("opacity", 0)
          .style("pointer-events", "none")
          .style("transition", "opacity 0.2s ease-in-out")
      }

      // Hover effects
      nodeGroup
        .on("mouseover", function() {
          d3.select(this).select(".main-circle")
            .transition().duration(200)
            .attr("r", isParent ? 22 : 17)
            .attr("fill", isParent ? "#a3e635" : "url(#hover-gradient)")
          d3.select(this).select(".relationship-text").style("opacity", 1)
        })
        .on("mouseout", function() {
          d3.select(this).select(".main-circle")
            .transition().duration(200)
            .attr("r", isParent ? 20 : 15)
            .attr("fill", isParent ? "#a3e635" : "#18181b")
          d3.select(this).select(".relationship-text").style("opacity", 0)
        })
    })

    // Force simulation
    const simulation = d3.forceSimulation(nodes)
      .force("link", d3.forceLink(links).id(d => d.id).distance(isMobile() ? 90 : 150).strength(0.7))
      .force("charge", d3.forceManyBody().strength(isMobile() ? -300 : -500))
      .force("center", d3.forceCenter(width / 2, height / 2))
      .on("tick", ticked)

    function ticked() {
      link
        .attr("x1", d => d.source.x)
        .attr("y1", d => d.source.y)
        .attr("x2", d => d.target.x)
        .attr("y2", d => d.target.y)

      node.attr("transform", d => `translate(${d.x},${d.y})`)
    }

    function dragstarted(event, d) {
      if (!event.active) simulation.alphaTarget(0.1).restart()
      d.fx = d.x
      d.fy = d.y
      // Highlight dragged node and its links
      d3.select(event.sourceEvent.target.parentNode).raise()
      d3.select(event.sourceEvent.target).attr("stroke", "#ffffff");
      link
        .filter(l => l.source.id === d.id || l.target.id === d.id)
        .transition().duration(200)
        .attr("stroke-opacity", 1)
        .attr("stroke-width", 2.5);
    }

    function dragged(event, d) {
      d.fx = d.x = event.x;
      d.fy = d.y = event.y;
      ticked();
    }

    function dragended(event, d) {
      if (!event.active) simulation.alphaTarget(0);
      // Do not nullify fx and fy to keep the node in its new position.
      // d.fx = null;
      // d.fy = null;

      // Restore node and link styles
      d3.select(event.sourceEvent.target).attr("stroke", d.id === data.id ? "#a3e635" : "#6b7280");
      link
        .filter(l => l.source.id === d.id || l.target.id === d.id)
        .transition().duration(200)
        .attr("stroke-opacity", 0.6)
        .attr("stroke-width", 1.5);
    }

    function isMobile() {
      return width < 600;
    }

  }, [data, width, height, onNodeClick])

  return (
    <div ref={containerRef} className="w-full h-full" style={{ background: "#1e1e1e" }}>
      <style>{`
        @keyframes pulse {
          0% { stroke-width: 2; stroke-opacity: 0.8; }
          100% { stroke-width: 25; stroke-opacity: 0; }
        }
        .pulse-ring {
          animation: pulse 2s ease-out infinite;
        }
        .node-group {
          transition: transform 0.3s ease;
        }
      `}</style>
      <svg ref={svgRef} width={width} height={height}>
        <defs>
          <radialGradient id="hover-gradient" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#a3e635" />
            <stop offset="100%" stopColor="#60a5fa" />
          </radialGradient>
        </defs>
        <g className="graph-content" />
      </svg>
    </div>
  )
}
