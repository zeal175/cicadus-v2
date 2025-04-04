# Citation Graph Bugfix Documentation

## Overview
This document summarizes the fixes and improvements made to the citation graph component in Cicadus v2, addressing various issues including infinite update loops, rendering problems, and state management issues.

## Issues Fixed

### 1. Infinite Update Loop / Maximum Update Depth Errors
- Fixed circular dependencies in useEffect hooks that were causing infinite update loops
- Restructured component lifecycle to prevent cascading state updates
- Added proper initialization checks to prevent redundant renders
- Removed duplicate useEffect hooks with overlapping responsibilities

### 2. Component State Management
- Added proper state variables for drag functionality (`isDragging`, `draggingNodeId`, `dragStartPos`)
- Added missing viewBox state for panning and zooming
- Implemented loading state management to show progress during data processing
- Added refs (`renderingRef`, `initializedRef`, `positioningRef`) to manage rendering state

### 3. Function Order and Initialization
- Fixed "Cannot access X before initialization" errors by reordering function definitions
- Moved `setupForceGraph` and related functions before their usage in the component
- Added the missing `resetGraph` function for the reset button

### 4. Drag and Pan Functionality
- Implemented proper mouse/touch event handling for node dragging
- Added window-level event listeners for continued tracking during drags
- Fixed calculation of drag positions to prevent node jumping
- Improved panning functionality with proper event handling

### 5. Error Handling
- Added comprehensive error protection throughout the code
- Improved error handling for missing or incomplete data
- Added fallbacks for missing node positions or properties
- Ensured proper cleanup of D3 force simulations to prevent memory leaks

### 6. Node Positioning
- Enhanced node positioning with radial layout around the parent node
- Added checks to prevent unnecessary updates when node positions haven't changed significantly
- Improved force simulation configuration for better graph stability

## Related Improvements
These fixes complement earlier improvements to the citation tree building functionality:
- Better error handling in the Semantic Scholar API integration
- Improved citation cache management
- Enhanced arXiv ID processing by removing version numbers
- Better fallback handling for papers not found in the database

## Conclusion
The citation graph component now correctly displays citation relationships between papers with proper interactions and without any rendering errors or performance issues. The fixes ensure stable performance even with complex citation networks and prevent the previously encountered "Maximum update depth exceeded" errors.
