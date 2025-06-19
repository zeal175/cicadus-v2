"use client"

import { useState, useEffect, useRef, useCallback } from "react"
import { CircularProgress } from "@/components/ui/circular-progress"
import * as d3 from "d3"

export default function CitationForceGraph({ data, width = 800, height = 600, onNodeClick, zoomLevel = 1 }) {
  const [nodes, setNodes] = useState(data?.nodes || [])
  const [links, setLinks] = useState(data?.links || [])
  const [zoom, setZoom] = useState(zoomLevel / 100)
  const [viewBox, setViewBox] = useState({ x: 0, y: 0, width, height })
  
  const svgRef = useRef(null)
  const containerRef = useRef(null)

  const getRelationshipColor = (relationshipType) => {
    switch (relationshipType) {
      case "background": return "#5591F2";
      case "methodology": return "#9D55F2";
      case "comparison": return "#F2C555";
      case "builds_upon": return "#55F28A";
      case "critique": return "#F25555";
      default: return "#666666";
    }
  };

  useEffect(() => {
    setNodes(data.nodes)
    setLinks(data.links)
  }, [data])

  useEffect(() => {
    if (!svgRef.current || !nodes.length) return;

    const svg = d3.select(svgRef.current)
    const g = svg.select("g.graph-content")

    // Links
    let link = g.selectAll(".link").data(links, d => `${d.source.id}-${d.target.id}`);
    link.exit().remove();
    const linkEnter = link.enter().append("line")
      .attr("class", "link")
      .attr("stroke", d => getRelationshipColor(d.type))
      .attr("stroke-width", 1.5)
      .attr("stroke-opacity", 0.6);
    link = linkEnter.merge(link);

    // Nodes
    let node = g.selectAll(".node-group").data(nodes, d => d.id);
    node.exit().remove();
    const nodeEnter = node.enter().append("g")
      .attr("class", "node-group")
      .attr("data-id", d => d.id)
      .call(d3.drag()
        .on("start", dragstarted)
        .on("drag", dragged)
        .on("end", dragended));
        
    nodeEnter.each(function(d) {
      const nodeGroup = d3.select(this);

      // Main circle
      nodeGroup.append("circle")
        .attr("r", 12)
        .attr("fill", d.isParent ? "#a3e635" : "#60a5fa")
        .attr("stroke", "#1e1e1e")
        .attr("stroke-width", 2)
        .style("cursor", "pointer")
        .on("click", (event, d) => {
          if (onNodeClick) {
            const [x, y] = d3.pointer(event, containerRef.current);
            onNodeClick(d, x, y);
          }
        });

      // Relationship Badge
      if (d.relationship?.type && d.relationship.type !== "parent") {
        const badgeHeight = 18;
        const badgePadding = 5;
        const badgeText = d.relationship.type.toUpperCase();

        const tempText = nodeGroup.append("text").text(badgeText).attr("font-size", "10px").attr("font-weight", "600");
        const textWidth = tempText.node().getBBox().width;
        tempText.remove();
        
        const badgeWidth = textWidth + badgePadding * 2;

        nodeGroup.append("rect")
          .attr("class", "relationship-badge-bg")
          .attr("x", -badgeWidth / 2)
          .attr("y", -35)
          .attr("width", badgeWidth)
          .attr("height", badgeHeight)
          .attr("rx", 4)
          .attr("ry", 4)
          .attr("fill", getRelationshipColor(d.relationship.type));

        nodeGroup.append("text")
          .attr("class", "relationship-badge-text")
          .attr("x", 0)
          .attr("y", -26)
          .attr("text-anchor", "middle")
          .attr("alignment-baseline", "central")
          .attr("font-size", "10px")
          .attr("font-weight", "600")
          .attr("fill", "#ffffff")
          .text(badgeText);
      }
    });

    node = nodeEnter.merge(node);
    
    // Force simulation
    const simulation = d3.forceSimulation(nodes)
      .force("link", d3.forceLink(links).id(d => d.id).distance(100))
      .force("charge", d3.forceManyBody().strength(-300))
      .force("center", d3.forceCenter(width / 2, height / 2))
      .on("tick", ticked);

    function ticked() {
      link
        .attr("x1", d => d.source.x)
        .attr("y1", d => d.source.y)
        .attr("x2", d => d.target.x)
        .attr("y2", d => d.target.y);

      node.attr("transform", d => `translate(${d.x},${d.y})`);
    }

    function dragstarted(event, d) {
      if (!event.active) simulation.alphaTarget(0.3).restart();
      d.fx = d.x;
      d.fy = d.y;
    }

    function dragged(event, d) {
      d.fx = event.x;
      d.fy = event.y;
    }

    function dragended(event, d) {
      if (!event.active) simulation.alphaTarget(0);
      d.fx = null;
      d.fy = null;
    }

  }, [nodes, links, width, height, onNodeClick]);

  useEffect(() => {
    setViewBox({ x: 0, y: 0, width, height });
  }, [width, height]);
  
  useEffect(() => {
    setZoom(zoomLevel / 100)
  }, [zoomLevel])

  return (
    <div ref={containerRef} className="w-full h-full" style={{ background: '#1e1e1e' }}>
            <svg
              ref={svgRef}
              width={width}
              height={height}
        viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.width / zoom} ${viewBox.height / zoom}`}
        style={{ cursor: 'grab' }}
            >
        <g className="graph-content" />
            </svg>
    </div>
  );
}
