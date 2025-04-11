"use client"

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { cn } from '@/lib/utils'
import { RefreshCw, ZoomIn, ZoomOut, Calendar as CalendarIcon, Link as LinkIcon, ExternalLink as ExternalLinkIcon } from 'lucide-react'; import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { CircularProgress } from '@/components/ui/circular-progress'
import * as d3 from 'd3';

// Physics-based force graph implementation with natural interactions
class ForceGraph {
  constructor(nodes, links, options = {}) {
    // Identify parent node for special treatment
    this.parentNode = nodes.find(node => node.isParent);

    this.nodes = nodes.map(node => ({
      ...node,
      // Initialize with random positions for natural force settling
      x: node.x || Math.random() * (options.width || 800),
      y: node.y || Math.random() * (options.height || 600),
      vx: 0,
      vy: 0,
      fx: node.isParent ? options.width / 2 : null, // Fix x-position for parent node
      fy: node.isParent ? options.height / 2 : null, // Fix y-position for parent node
      radius: node.isParent ? 110 : 90, // Larger radius for nodes (increased from 90/75)
    }));

    this.links = links;
    this.options = {
      width: options.width || 800,
      height: options.height || 600,
      strength: options.strength || -600, // Increased repulsion strength for more spacing (-400 -> -600) 
      linkStrength: options.linkStrength || 0.5, // Slightly reduced link strength for more space (0.7 -> 0.5)
      distance: options.distance || 180, // Increased distance between nodes (100 -> 180)
      decay: options.decay || 0.97, // Higher decay for smoother movement (0.95 -> 0.97)
      collideRadius: options.collideRadius || 95, // Larger collision radius (60 -> 95)
      centerForce: options.centerForce || 0.15, // Reduced center force (0.2 -> 0.15)
      gravityX: options.width / 2 || 400, // X-center for gravity
      gravityY: options.height / 2 || 300, // Y-center for gravity
      alphaDecay: 0.007, // Slower cooling for smoother settling (0.01 -> 0.007)
      alphaMin: 0.0005, // Lower min alpha for more gradual settling (0.001 -> 0.0005)
      alpha: 1, // Current "temperature" of the simulation
      iterations: 4, // More iterations per tick for smoother motion (3 -> 4)
    };

    console.log("Physics-based ForceGraph initialized with options:", this.options);
  }

  initialize() {
    const centerX = this.options.width / 2;
    const centerY = this.options.height / 2;

    // Always place parent node exactly at center
    if (this.parentNode) {
      const parentNodeInArray = this.nodes.find(n => n.id === this.parentNode.id);
      if (parentNodeInArray) {
        parentNodeInArray.x = centerX;
        parentNodeInArray.y = centerY;
        parentNodeInArray.fx = centerX; // Fixed X position
        parentNodeInArray.fy = centerY; // Fixed Y position
      }
    }

    // Initialize child nodes in a radial pattern with some randomness
    this.initializeRadialLayout();

    // Reset velocities
    this.nodes.forEach(node => {
      node.vx = 0;
      node.vy = 0;
    });
  }

  // Initialize nodes in a radial pattern with some randomness for natural layout
  initializeRadialLayout() {
    const centerX = this.options.width / 2;
    const centerY = this.options.height / 2;

    // Use a reasonable radius to position nodes from center
    const radius = Math.min(this.options.width, this.options.height) * 0.3; // 30% of available space

    // Filter non-parent nodes
    const childNodes = this.nodes.filter(n => !n.fx && !n.fy);

    // Limit visible nodes if too many (show max 15-20 nodes at once)
    const maxVisibleNodes = 15;
    const visibleNodes = childNodes.length > maxVisibleNodes ?
      childNodes.slice(0, maxVisibleNodes) : childNodes;

    const childCount = visibleNodes.length;

    console.log(`Initializing ${childCount} child nodes in optimized layout around center (${centerX}, ${centerY})`);

    // Calculate how to arrange nodes in a more balanced way
    // For small sets, use a circle. For larger sets, use a grid-like pattern
    if (childCount <= 8) {
      // Simple circle for small number of nodes
      visibleNodes.forEach((node, i) => {
        const angle = (i / childCount) * 2 * Math.PI;
        // Less randomness for more consistent spacing
        const randomRadius = radius * (0.9 + Math.random() * 0.1);
        const randomAngle = angle;

        node.x = centerX + randomRadius * Math.cos(randomAngle);
        node.y = centerY + randomRadius * Math.sin(randomAngle);
      });
    } else {
      // Use a grid-like pattern for more nodes
      // This creates concentric rings with more nodes in outer rings
      let placedNodes = 0;
      let ringIndex = 1;

      while (placedNodes < visibleNodes.length) {
        // Each ring can fit roughly 2πr/nodeSize nodes
        // We use nodeSize ~= 160 based on the boxWidth in the code
        const nodesInRing = Math.min(
          Math.floor(2 * Math.PI * ringIndex * 0.7), // Scale factor to prevent overlap
          visibleNodes.length - placedNodes
        );

        if (nodesInRing <= 0) break;

        // Place nodes in this ring
        for (let i = 0; i < nodesInRing && placedNodes < visibleNodes.length; i++) {
          const angle = (i / nodesInRing) * 2 * Math.PI;
          const ringRadius = radius * (0.4 + (ringIndex * 0.3)); // Scale ring radius

          visibleNodes[placedNodes].x = centerX + ringRadius * Math.cos(angle);
          visibleNodes[placedNodes].y = centerY + ringRadius * Math.sin(angle);

          placedNodes++;
        }

        ringIndex++;
      }
    }

    // If we had to limit visible nodes, position the others randomly far from the center
    if (childNodes.length > maxVisibleNodes) {
      childNodes.slice(maxVisibleNodes).forEach(node => {
        // Position these nodes far away (they'll be moved into view when needed)
        const farAngle = Math.random() * 2 * Math.PI;
        const farDistance = radius * 2;

        node.x = centerX + farDistance * Math.cos(farAngle);
        node.y = centerY + farDistance * Math.sin(farAngle);
      });
    }
  }

  // Apply all forces to nodes for one simulation step
  applyForces() {
    const centerX = this.options.gravityX;
    const centerY = this.options.gravityY;

    // Get node pairs for force calculations
    const nodePairs = [];
    for (let i = 0; i < this.nodes.length; i++) {
      for (let j = i + 1; j < this.nodes.length; j++) {
        nodePairs.push([this.nodes[i], this.nodes[j]]);
      }
    }

    // Apply repulsive force between all node pairs (electric force)
    nodePairs.forEach(([nodeA, nodeB]) => {
      // Skip if both nodes have fixed positions
      if ((nodeA.fx !== undefined && nodeA.fy !== undefined) &&
        (nodeB.fx !== undefined && nodeB.fy !== undefined)) {
        return;
      }

      const dx = nodeB.x - nodeA.x;
      const dy = nodeB.y - nodeA.y;
      const distance = Math.sqrt(dx * dx + dy * dy) || 1;

      // Prevent extreme forces with a minimum distance
      const minDistance = 10;
      const clampedDistance = Math.max(minDistance, distance);

      // Calculate repulsive force (inverse square law like electric repulsion)
      const repulsiveForce = this.options.strength / (clampedDistance * clampedDistance);

      // Apply force with direction
      const forceX = (dx / distance) * repulsiveForce;
      const forceY = (dy / distance) * repulsiveForce;

      // Apply forces to nodes that aren't fixed
      if (nodeA.fx === undefined || nodeA.fy === undefined) {
        nodeA.vx -= forceX;
        nodeA.vy -= forceY;
      }

      if (nodeB.fx === undefined || nodeB.fy === undefined) {
        nodeB.vx += forceX;
        nodeB.vy += forceY;
      }
    });

    // Apply attractive force along links (spring force)
    this.links.forEach(link => {
      const sourceNode = this.nodes.find(n => n.id === link.source);
      const targetNode = this.nodes.find(n => n.id === link.target);

      if (!sourceNode || !targetNode) return;

      // Skip if both nodes have fixed positions
      if ((sourceNode.fx !== undefined && sourceNode.fy !== undefined) &&
        (targetNode.fx !== undefined && targetNode.fy !== undefined)) {
        return;
      }

      const dx = targetNode.x - sourceNode.x;
      const dy = targetNode.y - sourceNode.y;
      const distance = Math.sqrt(dx * dx + dy * dy) || 1;

      // Calculate force based on difference from ideal distance (spring force)
      const idealDistance = this.options.distance;
      const displacement = (distance - idealDistance) / distance;

      // Stronger force for large deviations, weaker for small ones (non-linear spring)
      const springForce = displacement * this.options.linkStrength * (1 + Math.abs(displacement) * 0.5);

      // Apply forces to non-fixed nodes
      const forceX = dx * springForce;
      const forceY = dy * springForce;

      if (sourceNode.fx === undefined || sourceNode.fy === undefined) {
        sourceNode.vx += forceX;
        sourceNode.vy += forceY;
      }// ... existing code ...

      // Node rectangle instead of circle
      const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
      rect.setAttribute("x", -boxWidth / 2);
      rect.setAttribute("y", -boxHeight / 2);
      rect.setAttribute("width", boxWidth);
      rect.setAttribute("height", boxHeight);
      rect.setAttribute("rx", 8);
      rect.setAttribute("ry", 8);

      const isSelected = node.id === selectedNodeId;
      const isHovered = hoveredNode && node.id === hoveredNode.id;


      // Node styling - enhanced black and green aesthetic with semantic indicators
      if (node.isParent) {
        rect.setAttribute("fill", "#111111"); // Darker black for parent
        rect.setAttribute("stroke", "#32FF32"); // Bright green for stroke
        rect.setAttribute("stroke-width", isSelected ? "3" : "2");
        // Add glow effect for selected/hovered nodes
        if (isSelected || isHovered) {
          rect.setAttribute("filter", "url(#glow)");
        }
      } else {
        rect.setAttribute("fill", "#0A0A0A"); // Even darker for child nodes
        rect.setAttribute("stroke", isSelected ? "#32FF32" : "#1AE01A"); // Different green shade for non-selected
        rect.setAttribute("stroke-width", isSelected ? "2" : "1");
        rect.setAttribute("stroke-opacity", isHovered ? "1" : "0.8");
        // Add subtle glow for selected/hovered nodes
        if (isSelected || isHovered) {
          rect.setAttribute("filter", "url(#glow)");
        }
      }

      // Add subtle animation for hovered nodes
      if (isHovered) {
        const pulseAnimation = document.createElementNS("http://www.w3.org/2000/svg", "animate");
        pulseAnimation.setAttribute("attributeName", "stroke-opacity");
        pulseAnimation.setAttribute("values", "0.8;1;0.8");
        pulseAnimation.setAttribute("dur", "1.5s");
        pulseAnimation.setAttribute("repeatCount", "indefinite");
        rect.appendChild(pulseAnimation);
      }

      nodeGroup.appendChild(rect);

      // ... existing code ...

      if (targetNode.fx === undefined || targetNode.fy === undefined) {
        targetNode.vx -= forceX;
        targetNode.vy -= forceY;
      }
    });

    // Apply collision force (prevent node overlap)
    nodePairs.forEach(([nodeA, nodeB]) => {
      // Skip if both nodes have fixed positions
      if ((nodeA.fx !== undefined && nodeA.fy !== undefined) &&
        (nodeB.fx !== undefined && nodeB.fy !== undefined)) {
        return;
      }

      const dx = nodeB.x - nodeA.x;
      const dy = nodeB.y - nodeA.y;
      const distance = Math.sqrt(dx * dx + dy * dy) || 1;

      // Sum of node radii as minimum distance
      const minSeparation = (nodeA.radius || this.options.collideRadius) +
        (nodeB.radius || this.options.collideRadius);

      // Apply strong repulsion if nodes are overlapping
      if (distance < minSeparation) {
        const force = (distance - minSeparation) / distance * 0.2; // Damping factor for stability
        const forceX = dx * force;
        const forceY = dy * force;

        if (nodeA.fx === undefined || nodeA.fy === undefined) {
          nodeA.vx += forceX;
          nodeA.vy += forceY;
        }

        if (nodeB.fx === undefined || nodeB.fy === undefined) {
          nodeB.vx -= forceX;
          nodeB.vy -= forceY;
        }
      }
    });

    // Apply center gravity force (weak attraction to center)
    this.nodes.forEach(node => {
      // Skip nodes with fixed positions
      if (node.fx !== undefined && node.fy !== undefined) return;

      const dx = centerX - node.x;
      const dy = centerY - node.y;
      const distance = Math.sqrt(dx * dx + dy * dy);

      // Apply center force with distance falloff (stronger for far nodes)
      const gravityFactor = this.options.centerForce * (1 + distance / 1000);

      node.vx += dx * gravityFactor;
      node.vy += dy * gravityFactor;
    });
  }

  updatePositions() {
    // Update positions based on velocities
    this.nodes.forEach(node => {
      // Skip nodes with fixed positions
      if (node.fx !== undefined && node.fy !== undefined) {
        // Ensure fixed nodes stay exactly at their fixed positions
        node.x = node.fx;
        node.y = node.fy;
        node.vx = 0;
        node.vy = 0;
        return;
      }

      // Apply velocity to position
      node.x += node.vx;
      node.y += node.vy;

      // Apply velocity decay (damping)
      node.vx *= this.options.decay;
      node.vy *= this.options.decay;

      // Soft boundary constraint to keep nodes in view
      const padding = 50;
      const maxForce = 2;

      // Apply gentle force to keep nodes within bounds
      if (node.x < padding) {
        node.vx += Math.min(maxForce, (padding - node.x) * 0.05);
      } else if (node.x > this.options.width - padding) {
        node.vx -= Math.min(maxForce, (node.x - (this.options.width - padding)) * 0.05);
      }

      if (node.y < padding) {
        node.vy += Math.min(maxForce, (padding - node.y) * 0.05);
      } else if (node.y > this.options.height - padding) {
        node.vy -= Math.min(maxForce, (node.y - (this.options.height - padding)) * 0.05);
      }
    });
  }

  tick() {
    // Reduce alpha (temperature) each iteration
    this.options.alpha *= (1 - this.options.alphaDecay);

    // If simulation has cooled down, stop iterating
    if (this.options.alpha < this.options.alphaMin) {
      return false;
    }

    // Run multiple iterations per tick for smoother convergence
    for (let i = 0; i < this.options.iterations; i++) {
      this.applyForces();
      this.updatePositions();
    }

    // Continue running the simulation
    return true;
  }

  // Set center point (useful when dragging the graph)
  setCenter(x, y) {
    this.options.gravityX = x;
    this.options.gravityY = y;
  }

  // Reset simulation
  resetSimulation() {
    this.options.alpha = 1; // Reset temperature
    this.initializeRadialLayout();

    // Run several iterations to get a good starting position
    for (let i = 0; i < 100; i++) {
      this.tick();
    }
  }
}

export default function CitationForceGraph({
  data,
  width = 800,
  height = 600,
  onSelectNode
}) {
  // State for graph data
  const [nodes, setNodes] = useState([]);
  const [links, setLinks] = useState([]);
  const [hoveredNode, setHoveredNode] = useState(null);
  const [selectedNodeId, setSelectedNodeId] = useState(null);
  const [tooltipPosition, setTooltipPosition] = useState({ x: 0, y: 0 });
  const [forceGraph, setForceGraph] = useState(null);
  const [draggedNodes, setDraggedNodes] = useState({});
  const [loading, setLoading] = useState(false);
  const [simulationActive, setSimulationActive] = useState(true);

  // State for dragging and panning
  const [isDragging, setIsDragging] = useState(false);
  const [draggingNodeId, setDraggingNodeId] = useState(null);
  const [dragStartPos, setDragStartPos] = useState(null);
  const [zoom, setZoom] = useState(1);
  const [viewBox, setViewBox] = useState({ x: 0, y: 0, width: width, height: height });
  const [isPanning, setIsPanning] = useState(false);
  const [panStart, setPanStart] = useState({ x: 0, y: 0 });
  const [focusedNodeId, setFocusedNodeId] = useState(null);
  const [showDetailedInfo, setShowDetailedInfo] = useState(false);

  // Refs
  const containerRef = useRef(null);
  const svgRef = useRef(null);
  const initializedRef = useRef(false);
  const positioningRef = useRef(false);
  const renderingRef = useRef(false);
  const renderNodesRef = useRef(null);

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

  // Function to toggle simulation
  // Function to toggle simulation
  // Function to toggle simulation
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

    // Relationship type colors and definitions - expanded and enriched
    const relationshipStyles = {
      methodology: { color: "#4CAF50", label: "Methods", description: "Methodological foundation" },
      background: { color: "#2196F3", label: "Background", description: "Theoretical context" },
      improvement: { color: "#FF9800", label: "Improvement", description: "Extends prior work" },
      application: { color: "#9C27B0", label: "Application", description: "Applied implementation" },
      validation: { color: "#F44336", label: "Validation", description: "Experimental support" },
      comparison: { color: "#00BCD4", label: "Comparison", description: "Comparative analysis" },
      critique: { color: "#FF5722", label: "Critique", description: "Critical assessment" }
    };

    // Determine relationship type - properly extract from link data if present
    let relType = "background"; // Default fallback

    if (link && link.relationship && link.relationship.type) {
      relType = link.relationship.type;
    } else if (link && link.type) {
      relType = link.type;
    }

    // Relationship colors should be consistent but vary by type
    const style = relationshipStyles[relType] || relationshipStyles.background;

    // Create main line with appropriate style for relationship type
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


    // Different dash patterns for different relationship types
    switch (relType) {
      case "methodology":
        linkLine.setAttribute("stroke-dasharray", "5,5"); // Dashed
        break;
      case "improvement":
        linkLine.setAttribute("stroke-dasharray", "10,5"); // Long dash
        break;
      case "application":
        linkLine.setAttribute("stroke-dasharray", "2,2"); // Short dash
        break;
      case "validation":
        linkLine.setAttribute("stroke-dasharray", "8,2,2,2"); // Dash-dot
        break;
      case "critique":
        linkLine.setAttribute("stroke-dasharray", "3,3,10,3"); // Custom pattern
        break;
      default:
        linkLine.setAttribute("stroke-dasharray", "4,4"); // Default dashed
    }

    // Add hover card group
    const cardGroup = document.createElementNS("http://www.w3.org/2000/svg", "g");
    cardGroup.setAttribute("opacity", "0");

    // Calculate midpoint for hover card
    const midX = (source.x + target.x) / 2;
    const midY = (source.y + target.y) / 2;

    // Create hover card
    const card = document.createElementNS("http://www.w3.org/2000/svg", "rect");
    card.setAttribute("x", midX - 100);
    card.setAttribute("y", midY - 40);
    card.setAttribute("width", "200");
    card.setAttribute("height", "80");
    card.setAttribute("rx", "8");
    card.setAttribute("fill", "#1A1A1A");
    card.setAttribute("stroke", style.color);
    card.setAttribute("stroke-width", "1");

    // Add relationship type label
    const typeLabel = document.createElementNS("http://www.w3.org/2000/svg", "text");
    typeLabel.setAttribute("x", midX);
    typeLabel.setAttribute("y", midY - 20);
    typeLabel.setAttribute("text-anchor", "middle");
    typeLabel.setAttribute("fill", style.color);
    typeLabel.setAttribute("font-size", "12");
    typeLabel.textContent = style.label;

    // Add relationship description
    const description = document.createElementNS("http://www.w3.org/2000/svg", "text");
    description.setAttribute("x", midX);
    description.setAttribute("y", midY + 5);
    description.setAttribute("text-anchor", "middle");
    description.setAttribute("fill", "#FFFFFF");
    description.setAttribute("font-size", "10");

    // Use the relationship description from the data if available
    description.textContent = (link.relationship && link.relationship.reason)
      ? link.relationship.reason
      : style.description;

    // Add hover interaction
    linkGroup.addEventListener('mouseenter', () => {
      cardGroup.setAttribute("opacity", "1");
      linkLine.setAttribute("stroke-width", "3");
      linkLine.setAttribute("stroke-opacity", "1");
    });

    linkGroup.addEventListener('mouseleave', () => {
      cardGroup.setAttribute("opacity", "0");
      linkLine.setAttribute("stroke-width", "2");
      linkLine.setAttribute("stroke-opacity", "0.6");
    });

    // Assemble all elements
    cardGroup.appendChild(card);
    cardGroup.appendChild(typeLabel);
    cardGroup.appendChild(description);

    linkGroup.appendChild(linkLine);
    linkGroup.appendChild(cardGroup);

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
      

      if (connectedLinks) {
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
      }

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

  const handleNodeSelection = useCallback((node) => {
    console.log('Node selected:', node.id);
  
    // Toggle focus if clicking the same node, otherwise set new focus
    if (focusedNodeId === node.id) {
      setFocusedNodeId(null);
      setShowDetailedInfo(false);
    } else {
      setFocusedNodeId(node.id);
      setShowDetailedInfo(false); // Reset detailed view when selecting new node
      
      // Call the onSelectNode callback if provided
      if (onSelectNode && typeof onSelectNode === 'function') {
        onSelectNode(node);
      }
    }
  }, [focusedNodeId, onSelectNode]);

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
const createCylindricalCard = useCallback((link, position) => {
  const { x, y } = position;
  
  // Get relationship info
  const relType = link.relationship?.type || 'background';
  const reason = link.relationship?.reason || 'Related paper';
  
  // Relationship type colors
  const relationshipStyles = {
    methodology: { color: "#4CAF50", label: "Methods" },
    background: { color: "#2196F3", label: "Theoretical Context" },
    improvement: { color: "#FF9800", label: "Improvement" },
    application: { color: "#9C27B0", label: "Application" },
    validation: { color: "#F44336", label: "Validation" },
    comparison: { color: "#00BCD4", label: "Comparison" },
    critique: { color: "#FF5722", label: "Critique" }
  };
  
  const style = relationshipStyles[relType] || relationshipStyles.background;
  
  // Create container group
  const cardGroup = document.createElementNS("http://www.w3.org/2000/svg", "g");
  cardGroup.classList.add("relationship-card");
  cardGroup.setAttribute("data-relation-type", relType);
  
  // Base cylinder shape (capsule/pill shape)
  const capsuleWidth = 180;
  const capsuleHeight = showDetailedInfo ? 80 : 36;
  const radius = capsuleHeight / 2;
  
  // Create capsule/pill shape (rounded rectangle)
  const capsule = document.createElementNS("http://www.w3.org/2000/svg", "rect");
  capsule.setAttribute("x", x - capsuleWidth/2);
  capsule.setAttribute("y", y - capsuleHeight/2);
  capsule.setAttribute("width", capsuleWidth);
  capsule.setAttribute("height", capsuleHeight);
  capsule.setAttribute("rx", radius);
  capsule.setAttribute("ry", radius);
  capsule.setAttribute("fill", "#1A1A1A");
  capsule.setAttribute("stroke", style.color);
  capsule.setAttribute("stroke-width", "2");
  
  // Add gradient effect for cylinder look
  const gradientId = `cylinderGradient-${relType}`;
  
  // Check if we already have this gradient
  if (!document.getElementById(gradientId)) {
    const defs = svgRef.current.querySelector("defs") || 
                 (() => {
                   const newDefs = document.createElementNS("http://www.w3.org/2000/svg", "defs");
                   svgRef.current.appendChild(newDefs);
                   return newDefs;
                 })();
    
    const gradient = document.createElementNS("http://www.w3.org/2000/svg", "linearGradient");
    gradient.setAttribute("id", gradientId);
    gradient.setAttribute("x1", "0%");
    gradient.setAttribute("y1", "0%");
    gradient.setAttribute("x2", "100%");
    gradient.setAttribute("y2", "0%");
    
    const stop1 = document.createElementNS("http://www.w3.org/2000/svg", "stop");
    stop1.setAttribute("offset", "0%");
    stop1.setAttribute("stop-color", "#2A2A2A");
    
    const stop2 = document.createElementNS("http://www.w3.org/2000/svg", "stop");
    stop2.setAttribute("offset", "50%");
    stop2.setAttribute("stop-color", "#1A1A1A");
    
    const stop3 = document.createElementNS("http://www.w3.org/2000/svg", "stop");
    stop3.setAttribute("offset", "100%");
    stop3.setAttribute("stop-color", "#2A2A2A");
    
    gradient.appendChild(stop1);
    gradient.appendChild(stop2);
    gradient.appendChild(stop3);
    defs.appendChild(gradient);
  }
  
  capsule.setAttribute("fill", `url(#${gradientId})`);
  
  // Add relationship type label
  const typeLabel = document.createElementNS("http://www.w3.org/2000/svg", "text");
  typeLabel.setAttribute("x", x);
  typeLabel.setAttribute("y", y + 5); // Center vertically
  typeLabel.setAttribute("text-anchor", "middle");
  typeLabel.setAttribute("dominant-baseline", "middle");
  typeLabel.setAttribute("fill", style.color);
  typeLabel.setAttribute("font-size", "14");
  typeLabel.setAttribute("font-weight", "bold");
  typeLabel.textContent = style.label;
  
  // Add extended info for detailed view
  if (showDetailedInfo) {
    const descriptionBg = document.createElementNS("http://www.w3.org/2000/svg", "rect");
    descriptionBg.setAttribute("x", x - capsuleWidth/2 + 10);
    descriptionBg.setAttribute("y", y + 10);
    descriptionBg.setAttribute("width", capsuleWidth - 20);
    descriptionBg.setAttribute("height", 40);
    descriptionBg.setAttribute("rx", 5);
    descriptionBg.setAttribute("ry", 5);
    descriptionBg.setAttribute("fill", "#0A0A0A");
    descriptionBg.setAttribute("stroke", "none");
    
    const description = document.createElementNS("http://www.w3.org/2000/svg", "text");
    description.setAttribute("x", x);
    description.setAttribute("y", y + 30);
    description.setAttribute("text-anchor", "middle");
    description.setAttribute("fill", "#FFFFFF");
    description.setAttribute("font-size", "12");
    
    // Split long text into multiple lines if needed
    const words = reason.split(' ');
    const maxLineLength = 25;
    let line = '';
    let lineCount = 0;
    
    words.forEach(word => {
      const testLine = line + word + ' ';
      if (testLine.length > maxLineLength) {
        const tspan = document.createElementNS("http://www.w3.org/2000/svg", "tspan");
        tspan.setAttribute("x", x);
        tspan.setAttribute("dy", lineCount ? "1.2em" : 0);
        tspan.textContent = line;
        description.appendChild(tspan);
        line = word + ' ';
        lineCount++;
      } else {
        line = testLine;
      }
    });
    
    if (line.length > 0) {
      const tspan = document.createElementNS("http://www.w3.org/2000/svg", "tspan");
      tspan.setAttribute("x", x);
      tspan.setAttribute("dy", lineCount ? "1.2em" : 0);
      tspan.textContent = line;
      description.appendChild(tspan);
    }
    
    cardGroup.appendChild(descriptionBg);
    cardGroup.appendChild(description);
  }
  
  // Make cards interactive
  cardGroup.addEventListener('click', (event) => {
    event.stopPropagation();
    toggleDetailedInfo();
  });
  
  cardGroup.appendChild(capsule);
  cardGroup.appendChild(typeLabel);
  
  return cardGroup;
}, [showDetailedInfo, toggleDetailedInfo, svgRef]);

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
    // Safety checks
    if (!svgRef.current) {
      console.log("Cannot render graph - SVG ref not available");
      return;
    }

    if (!nodes) {
      console.log("Cannot render graph - nodes not defined");
      return;
    }

    if (nodes.length === 0) {
      console.log("Cannot render graph - nodes array is empty");
      return;
    }

    console.log(`Rendering ${nodes.length} nodes and ${links?.length || 0} links`);

    // Clear any existing content except defs
    const svg = svgRef.current;
    const defsElement = svg.querySelector('defs');

    // Clear SVG content but preserve defs
    while (svg.firstChild) {
      svg.removeChild(svg.firstChild);
    }

    // Add back the defs element if it existed
    if (defsElement) {
      svg.appendChild(defsElement);
    } else {
      // Create defs if it doesn't exist
      const defs = document.createElementNS("http://www.w3.org/2000/svg", "defs");

      // Create arrowhead marker
      // Create arrowhead marker
      const marker = document.createElementNS("http://www.w3.org/2000/svg", "marker");
      marker.setAttribute("id", "arrowhead");
      marker.setAttribute("viewBox", "0 0 10 10");
      marker.setAttribute("refX", "8");
      marker.setAttribute("refY", "5");
      marker.setAttribute("markerWidth", "8");
      marker.setAttribute("markerHeight", "8");
      marker.setAttribute("orient", "auto");

      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", "M 0 0 L 10 5 L 0 10 z");
      path.setAttribute("fill", "#AAAAAA"); // Changed from green to mild gray

      marker.appendChild(path);
      defs.appendChild(marker);

      // Add glow filter for nodes
      const filter = document.createElementNS("http://www.w3.org/2000/svg", "filter");
      filter.setAttribute("id", "glow");
      filter.setAttribute("x", "-50%");
      filter.setAttribute("y", "-50%");
      filter.setAttribute("width", "200%");
      filter.setAttribute("height", "200%");

      // Create the blur effect
      const feGaussianBlur = document.createElementNS("http://www.w3.org/2000/svg", "feGaussianBlur");
      feGaussianBlur.setAttribute("stdDeviation", "2");
      feGaussianBlur.setAttribute("result", "blur");

      // Create the color matrix for the gray glow
      const feColorMatrix = document.createElementNS("http://www.w3.org/2000/svg", "feColorMatrix");
      feColorMatrix.setAttribute("in", "blur");
      feColorMatrix.setAttribute("type", "matrix");
      feColorMatrix.setAttribute("values", "0 0 0 0 0.6 0 0 0 0 0.6 0 0 0 0 0.6 0 0 0 0.7 0"); // Changed to gray glow
      feColorMatrix.setAttribute("result", "glow");

      // Create the color matrix for the green glow


      // Merge the original with the glow
      const feMerge = document.createElementNS("http://www.w3.org/2000/svg", "feMerge");
      const feMergeNode1 = document.createElementNS("http://www.w3.org/2000/svg", "feMergeNode");
      feMergeNode1.setAttribute("in", "glow");
      const feMergeNode2 = document.createElementNS("http://www.w3.org/2000/svg", "feMergeNode");
      feMergeNode2.setAttribute("in", "SourceGraphic");

      feMerge.appendChild(feMergeNode1);
      feMerge.appendChild(feMergeNode2);

      filter.appendChild(feGaussianBlur);
      filter.appendChild(feColorMatrix);
      filter.appendChild(feMerge);

      defs.appendChild(filter);

      svg.appendChild(defs);
    }

    // Add grid for background
    renderGrid();

    // Create graph container
    const graphGroup = document.createElementNS("http://www.w3.org/2000/svg", "g");

    // Create links group
    const linksGroup = document.createElementNS("http://www.w3.org/2000/svg", "g");
    linksGroup.classList.add("links");
    graphGroup.appendChild(linksGroup);

    // Add links - ensure safety checks for missing node references
    if (links && links.length > 0) {
      links.forEach((link, i) => {
        const sourceId = typeof link.source === 'object' ? link.source.id : link.source;
        const targetId = typeof link.target === 'object' ? link.target.id : link.target;
        const source = nodes.find(n => n.id === sourceId);
        const target = nodes.find(n => n.id === targetId);

        if (!source || !target) return;

        const semanticLink = createSemanticLink(source, target, link);
        linksGroup.appendChild(semanticLink);
      });
    }
    else {
      console.log('No links to render');
    }

    // Add nodes group
    const nodesGroup = document.createElementNS("http://www.w3.org/2000/svg", "g");
    nodesGroup.classList.add("nodes");
    graphGroup.appendChild(nodesGroup);

    // Log how many nodes we're trying to render
    console.log(`Adding ${nodes.length} nodes to graph`);

    // Render all nodes regardless of their properties
    nodes.forEach((node, i) => {
      // Ensure node has position, assign default if missing
      if (typeof node.x !== 'number' || typeof node.y !== 'number') {
        console.warn(`Node ${i} (${node.id}) missing position data, assigning default position`);
        node.x = width / 2 + (Math.random() * 100 - 50);
        node.y = height / 2 + (Math.random() * 100 - 50);
      }


      const nodeGroup = document.createElementNS("http://www.w3.org/2000/svg", "g");
      nodeGroup.setAttribute("data-id", node.id);
      nodeGroup.setAttribute("transform", `translate(${node.x},${node.y})`);
      nodeGroup.classList.add("node");
      nodeGroup.classList.add(node.isParent ? "parent-node" : "child-node");

      // Node sizes
      const boxWidth = node.isParent ? 180 : 160;
      const boxHeight = node.isParent ? 100 : 85;


      createRelationshipRing(nodeGroup, node, boxWidth, boxHeight);

      // Node rectangle instead of circle
      const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
      rect.setAttribute("x", -boxWidth / 2);
      rect.setAttribute("y", -boxHeight / 2);
      rect.setAttribute("width", boxWidth);
      rect.setAttribute("height", boxHeight);
      rect.setAttribute("rx", 8);
      rect.setAttribute("ry", 8);

      const isSelected = node.id === selectedNodeId;
      const isHovered = hoveredNode && node.id === hoveredNode.id;



      // Node styling - enhanced black and green aesthetic with semantic indicators
      if (node.isParent) {
        rect.setAttribute("fill", "#111111"); // Darker black for parent
        rect.setAttribute("stroke", "#BBBBBB"); // Changed to mild gray for stroke
        rect.setAttribute("stroke-width", isSelected ? "3" : "2");
        // Add glow effect for selected/hovered nodes
        if (isSelected || isHovered) {
          rect.setAttribute("filter", "url(#glow)");
        }
      } else {
        rect.setAttribute("fill", "#0A0A0A"); // Even darker for child nodes
        rect.setAttribute("stroke", isSelected ? "#CCCCCC" : "#999999"); // Changed to different gray shades
        rect.setAttribute("stroke-width", isSelected ? "2" : "1");
        rect.setAttribute("stroke-opacity", isHovered ? "1" : "0.8");
        // Add subtle glow for selected/hovered nodes
        if (isSelected || isHovered) {
          rect.setAttribute("filter", "url(#glow)");
        }
      }
      // Add connection count badge
      const connectionCount = links.filter(link =>
        link.source === node.id || link.target === node.id
      ).length;

      addConnectionBadge(nodeGroup, node, boxWidth, boxHeight, connectionCount);

      if (focusedNodeId) {
        // Add semi-transparent overlay to dim unfocused elements
        const overlay = document.createElementNS("http://www.w3.org/2000/svg", "rect");
        overlay.setAttribute("x", 0);
        overlay.setAttribute("y", 0);
        overlay.setAttribute("width", width);
        overlay.setAttribute("height", height);
        overlay.setAttribute("fill", "#000000");
        overlay.setAttribute("opacity", "0.7");
        overlay.classList.add("focus-overlay");
        
        // Make sure overlay is below nodes but above grid
        const firstNodeGroup = svg.querySelector(".nodes");
        if (firstNodeGroup) {
          svg.insertBefore(overlay, firstNodeGroup);
        }
        
        // Highlight the focused node and its links
        const focusedNode = nodes.find(n => n.id === focusedNodeId);
        if (focusedNode) {
          // Find connected links
          const connectedLinks = links.filter(link => {
            const sourceId = typeof link.source === 'object' ? link.source.id : link.source;
            const targetId = typeof link.target === 'object' ? link.target.id : link.target;
            return sourceId === focusedNodeId || targetId === focusedNodeId;
          });
          
          // Highlight connected nodes
          const connectedNodeIds = new Set();
          connectedLinks.forEach(link => {
            const sourceId = typeof link.source === 'object' ? link.source.id : link.source;
            const targetId = typeof link.target === 'object' ? link.target.id : link.target;
            connectedNodeIds.add(sourceId);
            connectedNodeIds.add(targetId);
          });
          
          // Make focused and connected nodes appear above overlay
          connectedNodeIds.forEach(nodeId => {
            const nodeElement = svg.querySelector(`g[data-id="${nodeId}"]`);
            if (nodeElement) {
              // Clone and reappend to bring to front
              const clone = nodeElement.cloneNode(true);
              nodeElement.parentNode.appendChild(clone);
              nodeElement.parentNode.removeChild(nodeElement);
              
              // Add highlight effect
              const rect = clone.querySelector('rect');
              if (rect) {
                rect.setAttribute("filter", "url(#glow)");
                if (nodeId === focusedNodeId) {
                  rect.setAttribute("stroke-width", "3");
                }
              }
              
              // Add click event listener to the clone
              clone.addEventListener('click', (event) => {
                event.stopPropagation();
                const node = nodes.find(n => n.id === nodeId);
                if (node) {
                  handleNodeSelection(node);
                }
              });
            }
          });
          
          // Add cylindrical relationship cards for each connection
          connectedLinks.forEach(link => {
            const sourceId = typeof link.source === 'object' ? link.source.id : link.source;
            const targetId = typeof link.target === 'object' ? link.target.id : link.target;
            
            // Skip if this is not connected to the focused node
            if (sourceId !== focusedNodeId && targetId !== focusedNodeId) return;
            
            // Determine the other node
            const otherId = sourceId === focusedNodeId ? targetId : sourceId;
            const otherNode = nodes.find(n => n.id === otherId);
            
            if (!otherNode) return;
            
            // Calculate position for the card (midpoint between nodes)
            const focusedNodePos = nodes.find(n => n.id === focusedNodeId);
            const otherNodePos = otherNode;
            
            if (focusedNodePos && otherNodePos) {
              // Calculate midpoint with offset
              const midX = (focusedNodePos.x + otherNodePos.x) / 2;
              const midY = (focusedNodePos.y + otherNodePos.y) / 2 - 40; // Offset above the link line
              
              // Create and add cylindrical card
              const cardGroup = createCylindricalCard(link, { x: midX, y: midY });
              svg.appendChild(cardGroup);
            }
          });
        }
      }
      // Add subtle animation for hovered nodes
      if (isHovered) {
        const pulseAnimation = document.createElementNS("http://www.w3.org/2000/svg", "animate");
        pulseAnimation.setAttribute("attributeName", "stroke-opacity");
        pulseAnimation.setAttribute("values", "0.8;1;0.8");
        pulseAnimation.setAttribute("dur", "1.5s");
        pulseAnimation.setAttribute("repeatCount", "indefinite");
        rect.appendChild(pulseAnimation);
      }

      nodeGroup.appendChild(rect);

      // Node content - ensure title has a fallback
      const title = document.createElementNS("http://www.w3.org/2000/svg", "text");
      title.setAttribute("text-anchor", "middle");
      title.setAttribute("y", -10);
      title.setAttribute("fill", "#CCCCCC"); // Light gray text
      title.setAttribute("font-size", node.isParent ? "14" : "12");

      // Safe title handling
      const nodeTitle = node.title || node.id || "Unknown";
      title.textContent = nodeTitle.length > 25 ? nodeTitle.substring(0, 22) + "..." : nodeTitle;

      nodeGroup.appendChild(title);

      // Add year if available (simplified content)
      if (node.year) {
        const year = document.createElementNS("http://www.w3.org/2000/svg", "text");
        year.setAttribute("text-anchor", "middle");
        year.setAttribute("y", 10);
        year.setAttribute("fill", "#999999"); // Medium gray for year
        year.setAttribute("font-size", "10");
        year.textContent = node.year;
        nodeGroup.appendChild(year);
      }

      // Make interactive - add click event
      nodeGroup.addEventListener('click', (event) => {
        event.stopPropagation();
        // Ensure the click is properly handled
        console.log('Node clicked:', node);
        handleNodeSelection(node);
      });

      // Add event listeners for drag and hover
      nodeGroup.addEventListener('mousedown', (event) => {
        event.stopPropagation();
        // Prevent default to ensure drag works properly
        event.preventDefault();
        handleDragStart(event, node.id);
      });

      nodeGroup.addEventListener('mouseover', (e) => {
        setHoveredNode(node);
        setTooltipPosition({ x: e.clientX, y: e.clientY });
      });

      nodeGroup.addEventListener('mouseout', () => {
        setHoveredNode(null);
      });

      // Add cursor pointer to make it clear nodes are clickable
      nodeGroup.style.cursor = 'pointer';

      nodesGroup.appendChild(nodeGroup);
    });

    // Add completed graph to SVG
    svg.appendChild(graphGroup);
    svg.addEventListener('click', handleBackgroundClick);

    return () => {
      svg.removeEventListener('click', handleBackgroundClick);
    };

    // Log success message
    console.log(`Graph rendering complete: ${nodes.length} nodes and ${links?.length || 0} links rendered`);
  }, [nodes, links, focusedNodeId, width, height, handleBackgroundClick, createCylindricalCard]);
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
    if (!data || !data.id) return;

    console.log("Processing citation data for graph visualization");
    setLoading(true);

    try {
      // Process parent node
      const parentNode = {
        id: data.id,
        title: data.title || "Unknown Paper",
        authors: Array.isArray(data.authors) ? data.authors : [],
        year: data.year || "",
        abstract: data.abstract || "",
        citations: data.citations || 0,
        url: data.url || "#",
        isParent: true,
      };

      // Process child nodes - ensure we have valid IDs to prevent duplicates
      const childNodes = Array.isArray(data.children)
        ? data.children
          .filter(child => child && (child.id || child.title)) // Filter out invalid children
          .map(child => ({
            id: child.id || `child-${Math.random().toString(36).substr(2, 9)}`,
            title: child.title || "Unknown Paper",
            authors: Array.isArray(child.authors) ? child.authors : [],
            year: child.year || "",
            abstract: child.abstract || "",
            citations: child.citations || 0,
            url: child.url || "#",
            isParent: false,
          }))
        : [];

      // Ensure no duplicate IDs
      const uniqueChildNodes = [];
      const seenIds = new Set();

      childNodes.forEach(node => {
        if (!seenIds.has(node.id)) {
          seenIds.add(node.id);
          uniqueChildNodes.push(node);
        } else {
          console.warn(`Duplicate node ID detected: ${node.id}, generating new ID`);
          const newNode = {
            ...node,
            id: `child-${Math.random().toString(36).substr(2, 9)}`
          };
          uniqueChildNodes.push(newNode);
          seenIds.add(newNode.id);
        }
      });

      // Combine nodes
      let allNodes = [parentNode, ...uniqueChildNodes];

      // Pre-position nodes in a circular layout before setting state
      const radius = Math.min(width, height) * 0.35;

      // Position parent in center
      parentNode.x = width / 2;
      parentNode.y = height / 2;
      parentNode.fx = width / 2;
      parentNode.fy = height / 2;

      // Position children in a circle
      if (uniqueChildNodes.length > 0) {
        uniqueChildNodes.forEach((node, index) => {
          const angle = (2 * Math.PI * index) / uniqueChildNodes.length;
          node.x = width / 2 + radius * Math.cos(angle);
          node.y = height / 2 + radius * Math.sin(angle);
          node.fx = node.x;
          node.fy = node.y;
        });
      }

      // Create links from parent to children
      const allLinks = uniqueChildNodes.map(child => ({
        source: parentNode.id,
        target: child.id,
      }));

      console.log(`Created ${allNodes.length} nodes and ${allLinks.length} links for graph`);

      // Update state with pre-positioned nodes
      setNodes(allNodes);
      setLinks(allLinks);

      // Mark as initialized since we've already positioned the nodes
      initializedRef.current = true;

      setLoading(false);
    } catch (error) {
      console.error("Error processing data for graph:", error);
      setLoading(false);
    }
  }, [data, width, height]);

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

      // Get mouse position relative to SVG
      const svgRect = svg.getBoundingClientRect();
      const mouseX = event.clientX - svgRect.left;
      const mouseY = event.clientY - svgRect.top;

      // Calculate zoom factor based on wheel delta
      const zoomFactor = event.deltaY < 0 ? 1.1 : 0.9;
      const newZoom = Math.max(0.1, Math.min(5, zoom * zoomFactor));

      // Calculate new viewBox to zoom toward mouse position
      if (newZoom !== zoom) {
        const viewBoxX = viewBox.x + (mouseX / zoom) * (1 - zoomFactor);
        const viewBoxY = viewBox.y + (mouseY / zoom) * (1 - zoomFactor);

        setViewBox({
          x: viewBoxX,
          y: viewBoxY,
          width: width,
          height: height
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
      // Only start panning if not interacting with a node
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
              className="w-full h-full overflow-visible"
              viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.width} ${viewBox.height}`}
              preserveAspectRatio="xMidYMid meet"
              width={width}
              height={height}
            >
              {/* SVG content will be rendered by renderNodes */}
            </svg>
          )}
        </div>

        {/* Paper details panel */}
        {selectedNodeId && (
          <div className="w-72 border-l border-gray-800 bg-[#111111] p-4 overflow-y-auto">
            {nodes.map(node => {
              if (node.id === selectedNodeId) {
                return (
                  <div key={node.id} className="space-y-4">
                    <h3 className="text-lg font-medium text-white">{node.title}</h3>

                    {node.year && (
                      <div className="flex items-center space-x-2">
                        <CalendarIcon className="w-4 h-4 text-gray-400" />
                        <span className="text-sm text-gray-300">{node.year}</span>
                      </div>
                    )}

                    {node.authors && node.authors.length > 0 && (
                      <div className="space-y-1">
                        <h4 className="text-sm font-medium text-gray-400">Authors</h4>
                        <p className="text-sm text-gray-300">
                          {node.authors.join(', ')}
                        </p>
                      </div>
                    )}

                    {node.abstract && (
                      <div className="space-y-1">
                        <h4 className="text-sm font-medium text-gray-400">Abstract</h4>
                        <p className="text-sm text-gray-300 line-clamp-6">
                          {node.abstract}
                        </p>
                        {node.abstract.length > 300 && (
                          <button className="text-xs text-lime-500 hover:underline">
                            Read more
                          </button>
                        )}
                      </div>
                    )}

                    {node.citations !== undefined && (
                      <div className="flex items-center space-x-2">
                        <LinkIcon className="w-4 h-4 text-gray-400" />
                        <span className="text-sm text-gray-300">
                          {node.citations} citations
                        </span>
                      </div>
                    )}

                    {node.url && node.url !== "#" && (
                      <a
                        href={node.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center space-x-2 text-sm text-lime-500 hover:underline"
                      >
                        <ExternalLinkIcon className="w-4 h-4" />
                        <span>View paper</span>
                      </a>
                    )}
                  </div>
                );
              }
              return null;
            })}
          </div>
        )}
      </div>
    </div>
  );
}