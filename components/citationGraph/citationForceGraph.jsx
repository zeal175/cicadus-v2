"use client"

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { cn } from '@/lib/utils'
import { RefreshCw, ZoomIn, ZoomOut, Calendar as CalendarIcon, Link as LinkIcon, ExternalLink as ExternalLinkIcon } from 'lucide-react'; import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { CircularProgress } from '@/components/ui/circular-progress'
import * as d3 from 'd3';


export default function CitationForceGraph({
  data, width = 800, height = 600, onSelectNode, zoomLevel = 1
}) {
  // State for graph data
  const [nodes, setNodes] = useState(data?.nodes || []);
  const [links, setLinks] = useState(data?.links || []);
  const [hoveredNode, setHoveredNode] = useState(null);
  const [tooltipPosition, setTooltipPosition] = useState({ x: 0, y: 0 });
  const [forceGraph, setForceGraph] = useState(null);
  const [draggedNodes, setDraggedNodes] = useState({});
  const [loading, setLoading] = useState(false);
  const [simulationActive, setSimulationActive] = useState(true);

  // State for dragging and panning
  const [isDragging, setIsDragging] = useState(false);
  const [draggingNodeId, setDraggingNodeId] = useState(null);
  const [dragStartPos, setDragStartPos] = useState(null);
  const [zoom, setZoom] = useState(zoomLevel / 100);
  const [viewBox, setViewBox] = useState({ x: 0, y: 0, width: width, height: height });
  const [isPanning, setIsPanning] = useState(false);
  const [panStart, setPanStart] = useState({ x: 0, y: 0 });
  const [focusedNodeId, setFocusedNodeId] = useState(null);

  // Update nodes and links when data changes
  useEffect(() => {
    if (data?.nodes && data?.links) {
      setNodes(data.nodes);
      setLinks(data.links);
      // Initialize force graph with new data
      if (forceGraph) {
        forceGraph.nodes = data.nodes;
        forceGraph.links = data.links;
        if (forceGraph?.restart) {
          forceGraph.restart(); // this is the correct method you defined
        }

      }
    }
  }, [data]);

  // Refs
  const containerRef = useRef(null);
  const svgRef = useRef(null);
  const initializedRef = useRef(false);
  const positioningRef = useRef(false);
  const renderingRef = useRef(false);
  const renderNodesRef = useRef(null);
  const pointerDownTimeRef = useRef(0);


  // Render grid background for the SVG
  // Render grid background for the SVG
  // Render grid background for the SVG
  const renderGrid = useCallback(() => {
    if (!svgRef.current) return;

    const svg = svgRef.current;
    const gridGroup = document.createElementNS("http://www.w3.org/2000/svg", "g");
    gridGroup.classList.add("grid");

    // Create grid pattern - make sure it's added to the background
    const gridSize = 30; // Larger grid size for a spacious look
    const numHLines = Math.ceil(height / gridSize);
    const numVLines = Math.ceil(width / gridSize);

    // Add horizontal grid lines - increased visibility
    for (let i = 0; i <= numHLines; i++) {
      const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
      line.setAttribute("x1", 0);
      line.setAttribute("y1", i * gridSize);
      line.setAttribute("x2", width);
      line.setAttribute("y2", i * gridSize);
      line.setAttribute("stroke", "#444444"); // Darker gray for better visibility
      line.setAttribute("stroke-width", "0.5");
      line.setAttribute("stroke-opacity", "0.25"); // Increased opacity
      gridGroup.appendChild(line);
    }

    // Add vertical grid lines - increased visibility
    for (let i = 0; i <= numVLines; i++) {
      const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
      line.setAttribute("x1", i * gridSize);
      line.setAttribute("y1", 0);
      line.setAttribute("x2", i * gridSize);
      line.setAttribute("y2", height);
      line.setAttribute("stroke", "#444444"); // Darker gray for better visibility
      line.setAttribute("stroke-width", "0.5");
      line.setAttribute("stroke-opacity", "0.25"); // Increased opacity
      gridGroup.appendChild(line);
    }

    // Add subtle grid points at intersections - more visible
    for (let i = 0; i <= numHLines; i++) {
      for (let j = 0; j <= numVLines; j++) {
        const point = document.createElementNS("http://www.w3.org/2000/svg", "circle");
        point.setAttribute("cx", j * gridSize);
        point.setAttribute("cy", i * gridSize);
        point.setAttribute("r", "1"); // Slightly larger points
        point.setAttribute("fill", "#555555"); // Lighter gray for points
        point.setAttribute("fill-opacity", "0.3"); // Increased opacity
        gridGroup.appendChild(point);
      }
    }

    // Make sure grid is the first element (background)
    if (svg.firstChild) {
      svg.insertBefore(gridGroup, svg.firstChild);
    } else {
      svg.appendChild(gridGroup);
    }
  }, [width, height]);

  useEffect(() => {
    setZoom(zoomLevel / 100);
  }, [zoomLevel]);



  const toggleSimulation = useCallback(() => {
    setSimulationActive(prev => {
      const newState = !prev;

      if (forceGraph && forceGraph.simulation) {
        if (newState) {
          // "Resume" simulation - just for UI state, nodes will still be fixed
          console.log("Simulation toggled on (UI only)");
        } else {
          // "Pause" simulation - already paused, just update UI state
          console.log("Simulation toggled off (UI only)");
        }
      }

      return newState;
    });
  }, [forceGraph]);
  // Handler for starting node drag
  const handleDragStart = useCallback((event, nodeId) => {
    console.log('Starting drag for node:', nodeId);
    setIsDragging(true);
    setDraggingNodeId(nodeId);

    // Store initial cursor position
    const clientX = event.clientX || (event.touches && event.touches[0].clientX);
    const clientY = event.clientY || (event.touches && event.touches[0].clientY);

    // Find the node's current position
    const node = nodes.find(n => n.id === nodeId);
    if (node) {
      // Store the node's current position as the drag start reference
      setDragStartPos({
        x: node.x,
        y: node.y,
        clientX: clientX,
        clientY: clientY
      });
    }

    // Prevent default to avoid text selection during drag
    event.preventDefault();
  }, [nodes]);

  const createSemanticLink = useCallback((source, target, link) => {
    const linkGroup = document.createElementNS("http://www.w3.org/2000/svg", "g");

    const relationshipStyles = {
      methodology: { color: "#4CAF50", label: "Methods" },
      background: { color: "#2196F3", label: "Background" },
      improvement: { color: "#FF9800", label: "Improvement" },
      application: { color: "#9C27B0", label: "Application" },
      validation: { color: "#F44336", label: "Validation" },
      comparison: { color: "#00BCD4", label: "Comparison" },
      critique: { color: "#FF5722", label: "Critique" }
    };

    let relType = "background";
    if (link?.relationship?.type) relType = link.relationship.type;
    else if (link?.type) relType = link.type;

    const style = relationshipStyles[relType] || relationshipStyles.background;

    const linkLine = document.createElementNS("http://www.w3.org/2000/svg", "line");
    linkLine.setAttribute("x1", source.x);
    linkLine.setAttribute("y1", source.y);
    linkLine.setAttribute("x2", target.x);
    linkLine.setAttribute("y2", target.y);
    linkLine.setAttribute("stroke", style.color);
    linkLine.setAttribute("stroke-width", "2");
    linkLine.setAttribute("stroke-opacity", "0.6");
    linkLine.setAttribute("data-source", source.id);
    linkLine.setAttribute("data-target", target.id);

    switch (relType) {
      case "methodology":
        linkLine.setAttribute("stroke-dasharray", "5,5");
        break;
      case "improvement":
        linkLine.setAttribute("stroke-dasharray", "10,5");
        break;
      case "application":
        linkLine.setAttribute("stroke-dasharray", "2,2");
        break;
      case "validation":
        linkLine.setAttribute("stroke-dasharray", "8,2,2,2");
        break;
      case "critique":
        linkLine.setAttribute("stroke-dasharray", "3,3,10,3");
        break;
      default:
        linkLine.setAttribute("stroke-dasharray", "4,4");
    }

    // Optional: add subtle hover effect (e.g., thicken the line)
    linkLine.addEventListener("mouseenter", () => {
      linkLine.setAttribute("stroke-opacity", "1");
      linkLine.setAttribute("stroke-width", "3");
    });

    linkLine.addEventListener("mouseleave", () => {
      linkLine.setAttribute("stroke-opacity", "0.6");
      linkLine.setAttribute("stroke-width", "2");
    });

    linkGroup.appendChild(linkLine);
    return linkGroup;
  }, []);


  // Update handleDragMove to handle breaking from radial layout
  // Improved drag handling for smoother node movement
  const handleDragMove = useCallback((event) => {
    if (!isDragging || !draggingNodeId || !dragStartPos) return;

    // Get current cursor position
    const clientX = event.clientX || (event.touches && event.touches[0].clientX);
    const clientY = event.clientY || (event.touches && event.touches[0].clientY);

    // Calculate drag distance in screen coordinates
    const deltaX = (clientX - dragStartPos.clientX) / zoom;
    const deltaY = (clientY - dragStartPos.clientY) / zoom;

    // Find the dragged node
    const draggedNode = nodes.find(n => n.id === draggingNodeId);
    if (!draggedNode) return;

    // Calculate new position for the dragged node with smoother movement
    const newX = dragStartPos.x + deltaX;
    const newY = dragStartPos.y + deltaY;

    // Performance optimization: Only update the DOM directly during drag
    // instead of re-rendering the entire component
    const nodeElement = svgRef.current?.querySelector(`g[data-id="${draggingNodeId}"]`);
    if (nodeElement) {
      // Update the node position directly in the DOM
      nodeElement.setAttribute('transform', `translate(${newX},${newY})`);

      // Update connected links
      const connectedLinks = svgRef.current?.querySelectorAll(
        `line[data-source="${draggingNodeId}"], line[data-target="${draggingNodeId}"]`
      );

      connectedLinks.forEach(link => {
        if (link.getAttribute('data-source') === draggingNodeId) {
          link.setAttribute('x1', newX);
          link.setAttribute('y1', newY);
        }
        if (link.getAttribute('data-target') === draggingNodeId) {
          link.setAttribute('x2', newX);
          link.setAttribute('y2', newY);
        }
      });

      const connectedLinkGroups = svgRef.current?.querySelectorAll(
        `g.relationship-card[data-relation-type]`
      );

      connectedLinkGroups.forEach(group => {
        const linkLine = group.querySelector("line");
        const card = group.querySelector("rect");
        const label = group.querySelector("text");

        // Compute new midpoint between source and target nodes
        const sourceId = linkLine?.getAttribute("data-source");
        const targetId = linkLine?.getAttribute("data-target");

        const source = nodes.find(n => n.id === sourceId);
        const target = nodes.find(n => n.id === targetId);
        if (!source || !target) return;

        const midX = (source.x + target.x) / 2;
        const midY = (source.y + target.y) / 2 - 40; // offset

        if (card) {
          card.setAttribute("x", midX - 100);
          card.setAttribute("y", midY - 40);
        }
        if (label) {
          label.setAttribute("x", midX);
          label.setAttribute("y", midY - 20);
        }
      });


      // Store the new position for state update on drag end
      draggedNode.x = newX;
      draggedNode.y = newY;
    }
  }, [isDragging, draggingNodeId, dragStartPos, nodes, zoom]);

  // Update handleDragEnd to maintain the free movement
  const handleDragEnd = useCallback(() => {
    if (isDragging && draggingNodeId) {
      console.log('Ending drag for node:', draggingNodeId);

      // Find the dragged node to store its final position
      const draggedNode = nodes.find(node => node.id === draggingNodeId);
      if (draggedNode) {
        // Update nodes state with the new position
        const updatedNodes = nodes.map(node => {
          if (node.id === draggingNodeId) {
            return {
              ...node,
              x: draggedNode.x,
              y: draggedNode.y,
              fx: draggedNode.x,
              fy: draggedNode.y,
              vx: 0,
              vy: 0
            };
          }
          return node;
        });

        // Update nodes state once at the end of drag
        setNodes(updatedNodes);

        // Save position in draggedNodes for future resets
        setDraggedNodes(prev => ({
          ...prev,
          [draggingNodeId]: {
            x: draggedNode.x,
            y: draggedNode.y
          }
        }));
      }
    }

    // Reset drag state
    setIsDragging(false);
    setDraggingNodeId(null);
    setDragStartPos(null);
  }, [isDragging, draggingNodeId, nodes]);

  const handleNodeSelect = (node) => {
    console.log("🧠 Node selected in graph:", node);

    // Use node.relationship directly if it already exists (from force graph)
    const enrichedNode = node.relationship
      ? node
      : data?.children?.find(child => child.id === node.id) || node;

    setSelectedPaper(enrichedNode);
  };



  const handleBackgroundClick = useCallback((event) => {
    // Only clear if clicking directly on SVG background (not on a node)
    if (event.target.tagName === 'svg' || event.target.classList.contains('grid')) {
      setFocusedNodeId(null);
      setShowDetailedInfo(false);
    }
  }, []);

  const toggleDetailedInfo = useCallback(() => {
    setShowDetailedInfo(prev => !prev);
  }, []);

  // Add this function to create cylindrical cards


  // Create a simplified renderer with better error handling
  // Function to render nodes and links
  // 1. Add relationship ring for nodes
  const createRelationshipRing = useCallback((nodeGroup, node, boxWidth, boxHeight) => {
    const ring = document.createElementNS("http://www.w3.org/2000/svg", "rect");
    const padding = 10;
    ring.setAttribute("x", -(boxWidth / 2 + padding));
    ring.setAttribute("y", -(boxHeight / 2 + padding));
    ring.setAttribute("width", boxWidth + (padding * 2));
    ring.setAttribute("height", boxHeight + (padding * 2));
    ring.setAttribute("rx", 12);
    ring.setAttribute("ry", 12);
    ring.setAttribute("fill", "none");
    ring.setAttribute("stroke", node.isParent ? "#32FF32" : "#1AE01A");
    ring.setAttribute("stroke-width", "1");
    ring.setAttribute("stroke-dasharray", "4 4");
    ring.setAttribute("opacity", "0.2");
    nodeGroup.insertBefore(ring, nodeGroup.firstChild);
  }, []);

  // 2. Enhanced link rendering
  const createEnhancedLink = useCallback((source, target, sourceId, targetId, isHighlighted) => {
    const linkGroup = document.createElementNS("http://www.w3.org/2000/svg", "g");

    const linkLine = document.createElementNS("http://www.w3.org/2000/svg", "line");
    linkLine.setAttribute("x1", source.x);
    linkLine.setAttribute("y1", source.y);
    linkLine.setAttribute("x2", target.x);
    linkLine.setAttribute("y2", target.y);
    linkLine.setAttribute("stroke", isHighlighted ? "#32FF32" : "#1AE01A");
    linkLine.setAttribute("stroke-width", isHighlighted ? "2" : "1.5");
    linkLine.setAttribute("stroke-opacity", isHighlighted ? "0.8" : "0.4");
    linkLine.setAttribute("marker-end", "url(#arrowhead)");

    linkLine.setAttribute("stroke-dasharray", "5,5");
    const animate = document.createElementNS("http://www.w3.org/2000/svg", "animate");
    animate.setAttribute("attributeName", "stroke-dashoffset");
    animate.setAttribute("from", "0");
    animate.setAttribute("to", "10");
    animate.setAttribute("dur", "1s");
    animate.setAttribute("repeatCount", "indefinite");
    linkLine.appendChild(animate);

    linkGroup.appendChild(linkLine);
    return linkGroup;
  }, []);

  // 3. Add connection count badge
  const addConnectionBadge = useCallback((nodeGroup, node, boxWidth, boxHeight, linkCount) => {
    if (linkCount > 0) {
      const badgeGroup = document.createElementNS("http://www.w3.org/2000/svg", "g");
      badgeGroup.setAttribute("transform", `translate(${boxWidth / 2 - 15},-${boxHeight / 2 - 15})`);

      const badge = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      badge.setAttribute("r", "12");
      badge.setAttribute("fill", node.isParent ? "#32FF32" : "#1AE01A");

      const count = document.createElementNS("http://www.w3.org/2000/svg", "text");
      count.setAttribute("text-anchor", "middle");
      count.setAttribute("dy", "0.3em");
      count.setAttribute("fill", "#000000");
      count.setAttribute("font-size", "10");
      count.textContent = linkCount;

      badgeGroup.appendChild(badge);
      badgeGroup.appendChild(count);
      nodeGroup.appendChild(badgeGroup);
    }
  }, []);

  const renderNodes = useCallback(() => {
    if (!svgRef.current || !nodes || nodes.length === 0) {
      console.warn("⚠️ SVG not ready or no nodes to render", { svgRef, nodes });
      return;
    }

    console.log("🖼️ Starting renderNodes with", nodes.length, "nodes");

    const svg = svgRef.current;

    // --- Clear SVG while preserving defs ---
    const existingDefs = svg.querySelector("defs");
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    if (existingDefs) svg.appendChild(existingDefs);

    renderGrid();

    const graphGroup = document.createElementNS("http://www.w3.org/2000/svg", "g");

    // --- LINKS ---
    const linksGroup = document.createElementNS("http://www.w3.org/2000/svg", "g");
    linksGroup.classList.add("links");

    links.forEach((link) => {
      const source = nodes.find(n => n.id === (link.source.id || link.source));
      const target = nodes.find(n => n.id === (link.target.id || link.target));
      if (source && target) {
        const semanticLink = createSemanticLink(source, target, link);
        linksGroup.appendChild(semanticLink);
      } else {
        console.warn("🔗 Link missing source/target:", link);
      }
    });

    graphGroup.appendChild(linksGroup);

    // --- NODES ---
    const nodesGroup = document.createElementNS("http://www.w3.org/2000/svg", "g");
    nodesGroup.classList.add("nodes");

    nodes.forEach((node, index) => {
      console.log(`🧠 Rendering node ${index + 1}/${nodes.length}`, node.title || node.id, node);

      const nodeGroup = document.createElementNS("http://www.w3.org/2000/svg", "g");
      nodeGroup.setAttribute("data-id", node.id);
      nodeGroup.classList.add("node");
      nodeGroup.setAttribute("transform", `translate(${node.x},${node.y})`);

      const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
      rect.setAttribute("x", -80);
      rect.setAttribute("y", -40);
      rect.setAttribute("width", 160);
      rect.setAttribute("height", 80);
      rect.setAttribute("rx", 8);
      rect.setAttribute("ry", 8);
      rect.setAttribute("fill", node.isParent ? "#333" : "#111");
      rect.setAttribute("stroke", "#999");
      nodeGroup.appendChild(rect);

      const text = document.createElementNS("http://www.w3.org/2000/svg", "text");
      text.setAttribute("text-anchor", "middle");
      text.setAttribute("y", 4);
      text.setAttribute("fill", "#fff");
      text.setAttribute("font-size", "11");
      text.textContent = (node.title || node.id || "Unknown").slice(0, 28);
      nodeGroup.appendChild(text);

      // Sanitize ID for safe use in querySelector
      const safeId = node.id.replace(/[^a-zA-Z0-9-_]/g, '_');

      // Create a group for the cylindrical tooltip
      const tooltipGroup = document.createElementNS("http://www.w3.org/2000/svg", "g");
      tooltipGroup.setAttribute("id", `hover-tooltip-${safeId}`);
      tooltipGroup.setAttribute("visibility", "hidden");

      // Cylindrical background rectangle
      const tooltipRect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
      tooltipRect.setAttribute("x", -50);
      tooltipRect.setAttribute("y", -60);
      tooltipRect.setAttribute("width", 100);
      tooltipRect.setAttribute("height", 24);
      tooltipRect.setAttribute("rx", 12);
      tooltipRect.setAttribute("fill", "#0f0");
      tooltipRect.setAttribute("opacity", "0.85");

      // Tooltip text (relationship type)
      const tooltipText = document.createElementNS("http://www.w3.org/2000/svg", "text");
      tooltipText.setAttribute("x", 0);
      tooltipText.setAttribute("y", -44);
      tooltipText.setAttribute("text-anchor", "middle");
      tooltipText.setAttribute("font-size", "12");
      tooltipText.setAttribute("fill", "#000");
      tooltipText.textContent = node.relationship?.type || "Unknown";

      // Append tooltip elements
      tooltipGroup.appendChild(tooltipRect);
      tooltipGroup.appendChild(tooltipText);
      nodeGroup.appendChild(tooltipGroup);

      // Hover interaction
      nodeGroup.addEventListener("mouseenter", () => {
        const el = svgRef.current?.querySelector(`#hover-tooltip-${safeId}`);
        if (el) el.setAttribute("visibility", "visible");
      });

      nodeGroup.addEventListener("mouseleave", () => {
        const el = svgRef.current?.querySelector(`#hover-tooltip-${safeId}`);
        if (el) el.setAttribute("visibility", "hidden");
      });


      // Cylindrical-style tooltip showing relationship type (above node)
      if (!node.isParent && node.relationship?.type) {
        const tooltipGroup = document.createElementNS("http://www.w3.org/2000/svg", "g");
        tooltipGroup.setAttribute("id", `hover-tooltip-${node.id}`);
        tooltipGroup.setAttribute("visibility", "hidden");

        const tooltipBox = document.createElementNS("http://www.w3.org/2000/svg", "rect");
        tooltipBox.setAttribute("x", -60);
        tooltipBox.setAttribute("y", -60);
        tooltipBox.setAttribute("width", 120);
        tooltipBox.setAttribute("height", 24);
        tooltipBox.setAttribute("rx", 12);
        tooltipBox.setAttribute("ry", 12);
        tooltipBox.setAttribute("fill", "#333");
        tooltipBox.setAttribute("stroke", "#1AE01A");
        tooltipBox.setAttribute("stroke-width", "1.5");

        const tooltipText = document.createElementNS("http://www.w3.org/2000/svg", "text");
        tooltipText.setAttribute("x", 0);
        tooltipText.setAttribute("y", -44);
        tooltipText.setAttribute("text-anchor", "middle");
        tooltipText.setAttribute("alignment-baseline", "middle");
        tooltipText.setAttribute("fill", "#fff");
        tooltipText.setAttribute("font-size", "10");
        tooltipText.textContent = node.relationship.type;

        tooltipGroup.appendChild(tooltipBox);
        tooltipGroup.appendChild(tooltipText);
        nodeGroup.appendChild(tooltipGroup);
      }

      // Inside renderNodes function (replace nodeGroup hover interaction section)
      nodeGroup.addEventListener("mouseenter", () => {
        setHoveredNode(node); // Store hovered node
        tooltipGroup.setAttribute("id", `hover-tooltip-${safeId}`);
        const tooltipEl = svgRef.current?.querySelector(`#hover-tooltip-${safeId}`);
        if (tooltipEl) {
          tooltipEl.setAttribute("visibility", "visible");
        }
      });

      nodeGroup.addEventListener("mouseleave", () => {
        const tooltipEl = svgRef.current?.querySelector(`#hover-tooltip-${safeId}`);
        if (tooltipEl) {
          tooltipEl.setAttribute("visibility", "hidden");
        }
      });

      nodeGroup.addEventListener("mousedown", (e) => handleDragStart(e, node.id));
      nodeGroup.addEventListener("touchstart", (e) => handleDragStart(e, node.id));



      // Click interaction



      nodesGroup.appendChild(nodeGroup);
    });

    // Add tooltip container
    const tooltip = document.createElementNS("http://www.w3.org/2000/svg", "text");
    tooltip.setAttribute("id", "node-tooltip");
    tooltip.setAttribute("x", "0");
    tooltip.setAttribute("y", "0");
    tooltip.setAttribute("fill", "#fff");
    tooltip.setAttribute("font-size", "10");
    tooltip.setAttribute("text-anchor", "middle");
    tooltip.setAttribute("visibility", "hidden");
    svg.appendChild(tooltip);


    graphGroup.appendChild(nodesGroup);
    svg.appendChild(graphGroup);

    console.log("✅ Finished rendering all nodes and links");
  }, [nodes, links, createSemanticLink, renderGrid]);




  // Store the render function in the ref OUTSIDE the function definition
  // This prevents the infinite update loop
  useEffect(() => {
    renderNodesRef.current = renderNodes;
  }, [renderNodes]);

  // Add a function to reset the graph layout
  const resetGraph = useCallback(() => {
    console.log("Resetting graph layout");

    // Clear any fixed positions and draggedNodes state
    setDraggedNodes({});

    // Reset the initialization flag to force re-positioning
    initializedRef.current = false;

    // Create a deep copy of nodes to avoid direct mutation
    const resetNodes = nodes.map(node => ({
      ...node,
      // Remove positions to allow re-positioning
      x: undefined,
      y: undefined,
      fx: undefined,
      fy: undefined
    }));

    // Pre-position nodes in a circular layout before updating state
    const radius = Math.min(width, height) * 0.35;

    // Find parent node
    const parentNode = resetNodes.find(node => node.isParent);

    // Position parent in center
    if (parentNode) {
      parentNode.x = width / 2;
      parentNode.y = height / 2;
      parentNode.fx = width / 2;
      parentNode.fy = height / 2;
    }

    // Position children in a circle
    const childNodes = resetNodes.filter(node => !node.isParent);
    if (childNodes.length > 0) {
      childNodes.forEach((node, index) => {
        const angle = (2 * Math.PI * index) / childNodes.length;
        node.x = width / 2 + radius * Math.cos(angle);
        node.y = height / 2 + radius * Math.sin(angle);
        node.fx = node.x;
        node.fy = node.y;
      });
    }

    // Update nodes state with pre-positioned nodes
    setNodes(resetNodes);

    // Mark as initialized since we've already positioned the nodes
    initializedRef.current = true;

    // If force graph exists, restart it briefly to establish positions then stop
    if (forceGraph) {
      console.log("Restarting force simulation after reset");
      forceGraph.restart();

      // Render immediately with the new positions
      if (renderNodesRef.current) {
        renderNodesRef.current();
      }

      // Stop after a short delay to ensure everything is stable
      setTimeout(() => {
        if (forceGraph.simulation) {
          forceGraph.simulation.stop();
        }
      }, 50);
    }
  }, [nodes, forceGraph, width, height]);

  // Set up the force-directed graph simulation with better error handling
  // Setup force graph with D3
  // Setup force graph with D3
  const setupForceGraph = useCallback(() => {
    try {
      if (!svgRef.current || !nodes.length) return null;

      console.log("Setting up D3 force simulation with draggable nodes");

      // Create a new force simulation with NO forces that cause movement
      const simulation = d3.forceSimulation(nodes)
        .force("link", d3.forceLink(links).id(d => d.id).distance(200))
        // Remove all forces that cause movement
        .force("charge", null)
        .force("center", null)
        .force("collision", null)
        .alphaDecay(1) // Immediate cooling
        .alphaMin(0.001);

      const radius = Math.min(width, height) / 2.5;
      const angleStep = (2 * Math.PI) / nodes.length;

      // Don't fix nodes in place - allow them to be dragged
      nodes.forEach((node, i) => {
        // Only set initial positions if they're not already set
        if (typeof node.x !== 'number' || typeof node.y !== 'number') {
          const angle = i * angleStep;
          node.x = width / 2 + radius * Math.cos(angle);
          node.y = height / 2 + radius * Math.sin(angle);
        }

        const simNode = simulation.nodes().find(n => n.id === node.id);
        if (simNode) {
          // Zero out velocities but don't fix positions
          simNode.vx = 0;
          simNode.vy = 0;

          // Update position if we set it above
          if (typeof node.x === 'number' && typeof node.y === 'number') {
            simNode.x = node.x;
            simNode.y = node.y;
          }
        }
      });
      // Create a force graph object with methods
      const forceGraph = {
        simulation,

        // Method to restart the simulation (with no movement)
        restart: () => {
          simulation.nodes().forEach(node => {
            // Zero velocities but don't fix positions
            node.vx = 0;
            node.vy = 0;
          });

          // Zero alpha to prevent movement
          simulation.alpha(0).restart();
          simulation.stop();
        },

        // Method to stop the simulation
        stop: () => {
          simulation.stop();
        },

        // Method to update node positions
        updateNodePositions: () => {
          // This will be called on each tick
          simulation.on("tick", () => {
            // Only fix positions for nodes being dragged
            simulation.nodes().forEach(node => {
              // Keep velocities at zero
              node.vx = 0;
              node.vy = 0;
            });

            if (renderNodesRef.current) {
              renderNodesRef.current();
            }
          });
        }
      };

      // Start the simulation (it will immediately stop)
      forceGraph.updateNodePositions();

      // Stop the simulation to prevent any movement
      simulation.stop();

      return forceGraph;
    } catch (error) {
      console.error("Error setting up force graph:", error);
      return null;
    }
  }, [nodes, links, width, height]);

  useEffect(() => {
    if (!data || !data.id || !data.children) return;

    const fetchSemanticRelationships = async () => {
      try {
        const response = await fetch('/api/semantic/relationship', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            parent: data,
            children: data.children,
          }),
        });

        const result = await response.json();

        if (result && result.enriched) {
          const enrichedChildren = result.enriched;

          const parentNode = {
            ...data,
            id: String(data.id),
            isParent: true,
            fx: width / 2,
            fy: height / 2,
            x: width / 2,
            y: height / 2,
            vx: 0,
            vy: 0,
          };

          const radius = Math.min(width, height) * 0.35;
          const centerX = width / 2;
          const centerY = height / 2;

          const childNodes = enrichedChildren.map((child, i) => {
            const angle = (2 * Math.PI * i) / enrichedChildren.length;
            const x = centerX + radius * Math.cos(angle);
            const y = centerY + radius * Math.sin(angle);

            return {
              ...child,
              id: String(child.id || `child-${i}`),
              isParent: false,
              x,
              y,
              fx: x,
              fy: y,
              vx: 0,
              vy: 0,
            };
          });

          const allNodes = [parentNode, ...childNodes];
          const allLinks = childNodes.map((child) => ({
            source: String(parentNode.id),
            target: String(child.id),
            relationship: child.relationship,
          }));

          // 👇 Apply everything to state
          setNodes(allNodes);
          setLinks(allLinks);

          // 👇 Force layout and render
          initializedRef.current = false;
          positionNodesInitially(); // center + circle layout
          if (renderNodesRef.current) renderNodesRef.current();
        }
      } catch (err) {
        console.error("❌ Semantic relationship enrichment failed:", err);
      }
    };

    fetchSemanticRelationships();
  }, [data?.id, data?.children?.length, width, height]);






  // Modify the positionNodesInitially function to not update state if nodes already have positions
  // Modify the positionNodesInitially function to not update state if nodes already have positions
  const positionNodesInitially = useCallback(() => {
    if (!nodes || nodes.length === 0) {
      console.log("Cannot position nodes - no nodes available");
      return;
    }

    // Skip if already positioned
    if (initializedRef.current) {
      console.log("Nodes already positioned, skipping");
      return;
    }

    console.log("Positioning nodes in a circular layout");

    try {
      // Deep copy nodes to avoid direct state mutation
      const newNodes = [...nodes];

      // Find parent node
      const parentNode = newNodes.find(node => node.isParent);

      // Position parent node in center
      if (parentNode) {
        const parentIndex = newNodes.findIndex(n => n.id === parentNode.id);
        if (parentIndex >= 0) {
          newNodes[parentIndex] = {
            ...newNodes[parentIndex],
            x: width / 2,
            y: height / 2,
            // Fix position initially
            fx: width / 2,
            fy: height / 2,
            vx: 0,
            vy: 0
          };
        }
      }

      // Filter child nodes
      const childNodes = newNodes.filter(node => !node.isParent);

      if (childNodes.length > 0) {
        // Calculate a good radius for the circle based on the number of nodes
        const radius = Math.min(width, height) * 0.35; // Use 35% of the smaller dimension

        // Position child nodes in a circle around the parent
        childNodes.forEach((child, index) => {
          // Calculate angle for this node (distribute evenly around the circle)
          const angle = (2 * Math.PI * index) / childNodes.length;

          // Calculate position using trigonometry
          const nodeX = width / 2 + radius * Math.cos(angle);
          const nodeY = height / 2 + radius * Math.sin(angle);

          // Update node position
          const nodeIndex = newNodes.findIndex(n => n.id === child.id);
          if (nodeIndex >= 0) {
            newNodes[nodeIndex] = {
              ...newNodes[nodeIndex],
              x: nodeX,
              y: nodeY,
              // Fix position initially
              fx: nodeX,
              fy: nodeY,
              vx: 0,
              vy: 0
            };
          }
        });
      }

      // Update nodes state with all positions
      console.log("Updating node positions with circular layout");
      setNodes(newNodes);

      // Mark as initialized
      initializedRef.current = true;
    } catch (error) {
      console.error("Error positioning nodes:", error);
    }
  }, [nodes, width, height]);

  // Update the useEffect to use a different approach
  useEffect(() => {
    if (!nodes || nodes.length === 0) return;

    console.log("Setting up force graph and positioning nodes");

    // Create a new force graph instance
    const newForceGraph = setupForceGraph();
    if (newForceGraph) {
      setForceGraph(newForceGraph);
      console.log("Force graph created");

      // Position nodes in a grid layout
      positionNodesInitially();

      // Start simulation
      newForceGraph.restart();

      // Force a render after positioning
      setTimeout(() => {
        if (renderNodesRef.current) {
          console.log("Forcing render after positioning");
          renderNodesRef.current();
        }
      }, 100);
    }

    if (!initializedRef.current) {
      console.log("Positioning nodes after enrichment");
      positionNodesInitially();
    }


    // Cleanup function
    return () => {
      if (newForceGraph) {
        console.log("Cleaning up force simulation");
        newForceGraph.stop();
      }
    };
  }, [nodes]);

  useEffect(() => {
    // Only render if we have nodes with positions
    if (nodes && nodes.length > 0 && nodes.some(n => typeof n.x === 'number')) {
      console.log("Nodes have positions, rendering graph");
      if (renderNodesRef.current) {
        renderNodesRef.current();
      }
    }
  }, [nodes]);

  // Add an effect to render the initial graph when the component mounts
  useEffect(() => {
    // Initial render
    if (svgRef.current && renderNodesRef.current) {
      console.log("Initial graph render");
      renderNodesRef.current();
    }
  }, []);// Only depend on nodes, not on functions that depend on nodes // Update dependency // Carefully select dependencies

  // Add event listeners when drag starts, remove them when it ends
  useEffect(() => {
    // Only add listeners if currently dragging
    if (isDragging && draggingNodeId) {
      console.log('Adding drag event listeners');

      // Add mouse/touch move and end listeners to window
      window.addEventListener('mousemove', handleDragMove);
      window.addEventListener('mouseup', handleDragEnd);
      window.addEventListener('touchmove', handleDragMove);
      window.addEventListener('touchend', handleDragEnd);

      // Clean up function
      return () => {
        console.log('Removing drag event listeners');
        window.removeEventListener('mousemove', handleDragMove);
        window.removeEventListener('mouseup', handleDragEnd);
        window.removeEventListener('touchmove', handleDragMove);
        window.removeEventListener('touchend', handleDragEnd);
      };
    }
  }, [isDragging, draggingNodeId, handleDragMove, handleDragEnd]);

  // Add event listeners for panning
  // Add wheel event for smoother zooming
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;

    const handleWheel = (event) => {
      event.preventDefault();

      const svgRect = svg.getBoundingClientRect();
      const mouseX = event.clientX - svgRect.left;
      const mouseY = event.clientY - svgRect.top;

      const zoomFactor = event.deltaY < 0 ? 1.1 : 0.9;
      const newZoom = Math.max(0.1, Math.min(5, zoom * zoomFactor));

      if (newZoom !== zoom) {
        const svgX = viewBox.x + mouseX / zoom;
        const svgY = viewBox.y + mouseY / zoom;

        const newWidth = viewBox.width / zoomFactor;
        const newHeight = viewBox.height / zoomFactor;

        const newX = svgX - (mouseX / newZoom);
        const newY = svgY - (mouseY / newZoom);

        setViewBox({
          x: newX,
          y: newY,
          width: newWidth,
          height: newHeight
        });

        setZoom(newZoom);
      }
    };


    svg.addEventListener('wheel', handleWheel, { passive: false });

    return () => {
      svg.removeEventListener('wheel', handleWheel);
    };
  }, [zoom, viewBox, width, height]);

  // Improve panning for smoother interaction
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;

    const handleMouseDown = (event) => {
      if (event.button === 0 && !event.target.closest('.node')) {
        setIsPanning(true);
        setPanStart({ x: event.clientX, y: event.clientY });
        svg.style.cursor = 'grabbing';
        event.preventDefault();
      }
    };

    const handleMouseMove = (event) => {
      if (isPanning) {
        const deltaX = event.clientX - panStart.x;
        const deltaY = event.clientY - panStart.y;

        // Scale movement by zoom level for consistent feel
        setViewBox(prev => ({
          x: prev.x - deltaX / zoom,
          y: prev.y - deltaY / zoom,
          width: prev.width,
          height: prev.height,
        }));

        setPanStart({ x: event.clientX, y: event.clientY });
      }
    };

    const handleMouseUp = () => {
      if (isPanning) {
        setIsPanning(false);
        svg.style.cursor = 'grab';
      }
    };

    svg.style.cursor = 'grab'; // Default cursor for panning
    svg.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    window.addEventListener('mouseleave', handleMouseUp);

    return () => {
      svg.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      window.removeEventListener('mouseleave', handleMouseUp);
    };
  }, [isPanning, panStart, zoom]);

  // Define the handler functions for SVG mouse events
  const handleSvgMouseDown = (event) => {
    // This is handled by the useEffect for panning now
    event.preventDefault();
  };

  const handleSvgMouseMove = (event) => {
    // This is handled by the useEffect for panning now
    event.preventDefault();
  };

  const handleSvgMouseUp = (event) => {
    // This is handled by the useEffect for panning now
    event.preventDefault();
  };

  return (
    <div className="w-full h-full overflow-hidden" ref={containerRef}>
      <div className="flex w-full">
        <div className="flex-1 p-2 flex justify-between items-center">
          <div className="flex items-center space-x-2">
            <Button
              variant="outline"
              size="xs"
              onClick={resetGraph}
              className="flex items-center gap-1 text-xs transition-all duration-300 bg-[#111111] border-lime-500 text-lime-500 hover:bg-gray-800 hover:text-white">
              <RefreshCw className="w-3 h-3" />
              Reset
            </Button>
            <span className="text-xs text-gray-400">{nodes.length} Papers</span>
          </div>
          <div className="flex items-center space-x-2">
            <Button
              variant="outline"
              size="xs"
              onClick={() => setZoom(prev => Math.max(0.5, prev - 0.1))}
              className="flex items-center gap-1 transition-all duration-300 hover:bg-gray-800 hover:text-white">
              <ZoomOut className="w-3 h-3" />
            </Button>
            <span className="text-xs text-gray-400 w-10 text-center">{Math.round(zoom * 100)}%</span>
            <Button
              variant="outline"
              size="xs"
              onClick={() => setZoom(prev => Math.min(2, prev + 0.1))}
              className="flex items-center gap-1 transition-all duration-300 hover:bg-gray-800 hover:text-white">
              <ZoomIn className="w-3 h-3" />
            </Button>
          </div>
        </div>
      </div>

      {/* Main graph view with paper details sidebar */}
      <div className="flex h-full">
        <div className="flex-1 relative">
          {loading ? (
            <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2">
              <CircularProgress size={40} />
            </div>
          ) : (
            <svg
              ref={svgRef}
              style={{ userSelect: 'none' }}
              className="w-full h-full overflow-visible"
              viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.width / zoom} ${viewBox.height / zoom}`}
              preserveAspectRatio="xMidYMid meet"
              width={width}
              height={height}
            >

              {/* SVG content will be rendered by renderNodes */}
            </svg>
          )}
        </div>



      </div>
    </div>
  );
}