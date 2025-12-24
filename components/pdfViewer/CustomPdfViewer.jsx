"use client";

import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { Button } from '@/components/ui/button';
import { 
  ChevronLeft, 
  ChevronRight, 
  ZoomIn, 
  ZoomOut, 
  RotateCw, 
  Download, 
  Printer, 
  Maximize2,
  Minimize2,
  Search,
  BookOpen,
  FileText,
  Loader2
} from 'lucide-react';

const CustomPdfViewer = ({ 
  pdfUrl, 
  onLoad, 
  onError, 
  className = "",
  showControls = true,
  showSidebar = true,
  initialZoom = 100,
  initialPage = 1
}) => {
  // Refs
  const containerRef = useRef(null);
  const scrollContainerRef = useRef(null);
  const canvasRefs = useRef(new Map());
  const textLayerRefs = useRef(new Map());
  const renderingTasks = useRef(new Map());
  const intersectionObserver = useRef(null);
  const resizeObserver = useRef(null);

  // State
  const [pdfDoc, setPdfDoc] = useState(null);
  const [currentPage, setCurrentPage] = useState(initialPage);
  const [totalPages, setTotalPages] = useState(0);
  const [zoom, setZoom] = useState(initialZoom);
  const [rotation, setRotation] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [pageThumbnails, setPageThumbnails] = useState([]);
  const [showThumbnails, setShowThumbnails] = useState(showSidebar);
  const [visiblePages, setVisiblePages] = useState(new Set());
  const [renderingProgress, setRenderingProgress] = useState(0);
  const [pageLoadingStates, setPageLoadingStates] = useState(new Map());

  // Load PDF.js dynamically
  useEffect(() => {
    const loadPdfJs = async () => {
      try {
        // Check if PDF.js is already loaded
        if (window.pdfjsLib) {
          loadPdf();
          return;
        }

        // Load PDF.js from CDN
        const script = document.createElement('script');
        script.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
        script.onload = () => {
          window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
          loadPdf();
        };
        script.onerror = () => {
          console.warn('PDF.js failed to load, falling back to iframe');
          setError('PDF.js failed to load, using fallback viewer');
          setLoading(false);
        };
        document.head.appendChild(script);
      } catch (err) {
        console.error('Failed to load PDF.js:', err);
        setError('Failed to load PDF viewer');
        setLoading(false);
        onError?.(err);
      }
    };

    loadPdfJs();
  }, [pdfUrl]);

  const loadPdf = useCallback(async () => {
    if (!pdfUrl || !window.pdfjsLib) return;

    try {
      setLoading(true);
      setError(null);
      setRenderingProgress(0);

      const loadingTask = window.pdfjsLib.getDocument({
        url: pdfUrl,
        cMapUrl: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/cmaps/',
        cMapPacked: true,
        disableAutoFetch: false,
        disableStream: false,
      });

      // Track loading progress
      loadingTask.onProgress = (progress) => {
        if (progress.total > 0) {
          setRenderingProgress(Math.round((progress.loaded / progress.total) * 50));
        }
      };

      const pdf = await loadingTask.promise;
      setPdfDoc(pdf);
      setTotalPages(pdf.numPages);
      setCurrentPage(1);
      
      // Generate thumbnails
      generateThumbnails(pdf);
      
      setLoading(false);
      setRenderingProgress(100);
      onLoad?.(pdf);
    } catch (err) {
      console.error('Failed to load PDF:', err);
      setError('Failed to load PDF document');
      setLoading(false);
      onError?.(err);
    }
  }, [pdfUrl, onLoad, onError]);

  const generateThumbnails = async (pdf) => {
    const thumbnails = [];
    const maxThumbnails = Math.min(pdf.numPages, 20); // Increased for better UX
    
    for (let i = 1; i <= maxThumbnails; i++) {
      try {
        const page = await pdf.getPage(i);
        const viewport = page.getViewport({ scale: 0.2 });
        const canvas = document.createElement('canvas');
        const context = canvas.getContext('2d');
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        
        await page.render({
          canvasContext: context,
          viewport: viewport
        }).promise;
        
        thumbnails.push({
          pageNumber: i,
          thumbnail: canvas.toDataURL()
        });
      } catch (err) {
        console.warn(`Failed to generate thumbnail for page ${i}:`, err);
      }
    }
    
    setPageThumbnails(thumbnails);
  };

  // High-quality page rendering with HiDPI support
  const renderPage = useCallback(async (pageNum) => {
    if (!pdfDoc || !canvasRefs.current.has(pageNum)) return;

    try {
      // Cancel any existing render task for this page
      const existingTask = renderingTasks.current.get(pageNum);
      if (existingTask) {
        existingTask.cancel();
      }

      // Set loading state for this page
      setPageLoadingStates(prev => new Map(prev).set(pageNum, true));

      const page = await pdfDoc.getPage(pageNum);
      const canvas = canvasRefs.current.get(pageNum);
      const textLayerDiv = textLayerRefs.current.get(pageNum);
      
      if (!canvas) return;

      // HiDPI rendering setup
      const outputScale = window.devicePixelRatio || 1;
      const scale = (zoom / 100) * outputScale;
      const viewport = page.getViewport({ 
        scale: scale, 
        rotation: rotation 
      });

      const context = canvas.getContext('2d');
      
      // Set canvas dimensions for HiDPI
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      canvas.style.width = Math.floor(viewport.width / outputScale) + 'px';
      canvas.style.height = Math.floor(viewport.height / outputScale) + 'px';

      // Apply transform for HiDPI
      const transform = outputScale !== 1 
        ? [outputScale, 0, 0, outputScale, 0, 0] 
        : null;

      const renderContext = {
        canvasContext: context,
        viewport: viewport,
        transform: transform
      };

      // Create render task
      const renderTask = page.render(renderContext);
      renderingTasks.current.set(pageNum, renderTask);

      await renderTask.promise;

      // Render text layer for better quality
      if (textLayerDiv) {
        textLayerDiv.innerHTML = '';
        textLayerDiv.style.width = Math.floor(viewport.width / outputScale) + 'px';
        textLayerDiv.style.height = Math.floor(viewport.height / outputScale) + 'px';
        textLayerDiv.style.left = '0px';
        textLayerDiv.style.top = '0px';
        textLayerDiv.style.transform = 'scale(1)';
        textLayerDiv.style.transformOrigin = '0% 0%';

        try {
          // Use the correct PDF.js API for text layer
          const textContent = await page.getTextContent();
          
          // Create text layer using the proper PDF.js API
          if (window.pdfjsLib.TextLayerBuilder) {
            const textLayer = new window.pdfjsLib.TextLayerBuilder({
              textLayerDiv: textLayerDiv,
              pageIndex: pageNum - 1,
              viewport: viewport
            });
            textLayer.setTextContent(textContent);
            textLayer.render();
          } else {
            // Fallback: create basic text layer manually
            textContent.items.forEach((textItem) => {
              const textDiv = document.createElement('div');
              textDiv.style.position = 'absolute';
              textDiv.style.left = textItem.transform[4] + 'px';
              textDiv.style.top = textItem.transform[5] + 'px';
              textDiv.style.fontSize = textItem.height + 'px';
              textDiv.style.fontFamily = textItem.fontName;
              textDiv.textContent = textItem.str;
              textDiv.style.color = 'transparent';
              textDiv.style.userSelect = 'text';
              textLayerDiv.appendChild(textDiv);
            });
          }
        } catch (textError) {
          console.warn(`Failed to render text layer for page ${pageNum}:`, textError);
          // Continue without text layer
        }
      }

      // Clear loading state
      setPageLoadingStates(prev => {
        const newMap = new Map(prev);
        newMap.delete(pageNum);
        return newMap;
      });

      renderingTasks.current.delete(pageNum);
    } catch (err) {
      if (err.name !== 'RenderingCancelledException') {
        console.error(`Failed to render page ${pageNum}:`, err);
        setPageLoadingStates(prev => {
          const newMap = new Map(prev);
          newMap.delete(pageNum);
          return newMap;
        });
      }
    }
  }, [pdfDoc, zoom, rotation]);

  // Intersection Observer for lazy loading
  useEffect(() => {
    if (!pdfDoc || !scrollContainerRef.current || totalPages === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const newVisiblePages = new Set(visiblePages);
        
        entries.forEach(entry => {
          const pageNum = parseInt(entry.target.dataset.pageNumber);
          
          if (entry.isIntersecting) {
            newVisiblePages.add(pageNum);
            renderPage(pageNum);
          } else {
            newVisiblePages.delete(pageNum);
            // Cancel rendering for pages out of view
            const task = renderingTasks.current.get(pageNum);
            if (task) {
              task.cancel();
              renderingTasks.current.delete(pageNum);
            }
          }
        });
        
        setVisiblePages(newVisiblePages);
      },
      { 
        root: scrollContainerRef.current,
        rootMargin: '500px' // Render pages 500px before they come into view
      }
    );

    intersectionObserver.current = observer;

    // Observe all page containers
    const pageContainers = scrollContainerRef.current.querySelectorAll('[data-page-number]');
    pageContainers.forEach(container => observer.observe(container));

    return () => {
      observer.disconnect();
    };
  }, [pdfDoc, totalPages, renderPage, visiblePages]);

  // Debug effect to log rendering state
  useEffect(() => {
    console.log('🔍 [PDF VIEWER DEBUG]', {
      pdfDoc: !!pdfDoc,
      totalPages,
      visiblePages: Array.from(visiblePages),
      canvasRefs: canvasRefs.current.size,
      textLayerRefs: textLayerRefs.current.size,
      pageLoadingStates: Array.from(pageLoadingStates.keys())
    });
  }, [pdfDoc, totalPages, visiblePages, pageLoadingStates]);

  // Handle zoom changes
  useEffect(() => {
    if (pdfDoc && visiblePages.size > 0) {
      // Re-render visible pages with new zoom
      visiblePages.forEach(pageNum => {
        renderPage(pageNum);
      });
    }
  }, [zoom, rotation, renderPage, visiblePages]);

  // Handle window resize
  useEffect(() => {
    const handleResize = () => {
      if (pdfDoc && visiblePages.size > 0) {
        // Re-render visible pages on resize
        visiblePages.forEach(pageNum => {
          renderPage(pageNum);
        });
      }
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [pdfDoc, visiblePages, renderPage]);

  // Navigation functions
  const goToPage = useCallback((pageNum) => {
    if (pageNum >= 1 && pageNum <= totalPages) {
      setCurrentPage(pageNum);
      // Scroll to page
      const pageElement = scrollContainerRef.current?.querySelector(`[data-page-number="${pageNum}"]`);
      if (pageElement) {
        pageElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  }, [totalPages]);

  const nextPage = useCallback(() => {
    if (currentPage < totalPages) {
      goToPage(currentPage + 1);
    }
  }, [currentPage, totalPages, goToPage]);

  const prevPage = useCallback(() => {
    if (currentPage > 1) {
      goToPage(currentPage - 1);
    }
  }, [currentPage, goToPage]);

  const zoomIn = useCallback(() => {
    setZoom(prev => Math.min(prev + 25, 300));
  }, []);

  const zoomOut = useCallback(() => {
    setZoom(prev => Math.max(prev - 25, 50));
  }, []);

  const resetZoom = useCallback(() => {
    setZoom(100);
  }, []);

  const rotate = useCallback(() => {
    setRotation(prev => (prev + 90) % 360);
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      containerRef.current?.requestFullscreen();
      setIsFullscreen(true);
    } else {
      document.exitFullscreen();
      setIsFullscreen(false);
    }
  }, []);

  const downloadPdf = useCallback(() => {
    if (pdfUrl) {
      const link = document.createElement('a');
      link.href = pdfUrl;
      link.download = 'document.pdf';
      link.click();
    }
  }, [pdfUrl]);

  const printPdf = useCallback(() => {
    if (pdfUrl) {
      window.open(pdfUrl, '_blank');
    }
  }, [pdfUrl]);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
      
      switch (e.key) {
        case 'ArrowLeft':
          e.preventDefault();
          prevPage();
          break;
        case 'ArrowRight':
          e.preventDefault();
          nextPage();
          break;
        case '+':
        case '=':
          e.preventDefault();
          zoomIn();
          break;
        case '-':
          e.preventDefault();
          zoomOut();
          break;
        case '0':
          e.preventDefault();
          resetZoom();
          break;
        case 'r':
        case 'R':
          e.preventDefault();
          rotate();
          break;
        case 'f':
        case 'F':
          e.preventDefault();
          toggleFullscreen();
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [prevPage, nextPage, zoomIn, zoomOut, resetZoom, rotate, toggleFullscreen]);

  // Track current page based on scroll position
  useEffect(() => {
    const handleScroll = () => {
      if (!scrollContainerRef.current) return;
      
      const scrollTop = scrollContainerRef.current.scrollTop;
      const pageContainers = scrollContainerRef.current.querySelectorAll('[data-page-number]');
      
      let newCurrentPage = 1;
      pageContainers.forEach(container => {
        const rect = container.getBoundingClientRect();
        const containerRect = scrollContainerRef.current.getBoundingClientRect();
        
        if (rect.top <= containerRect.top + 100) { // 100px threshold
          newCurrentPage = parseInt(container.dataset.pageNumber);
        }
      });
      
      if (newCurrentPage !== currentPage) {
        setCurrentPage(newCurrentPage);
      }
    };

    const scrollContainer = scrollContainerRef.current;
    if (scrollContainer) {
      scrollContainer.addEventListener('scroll', handleScroll);
      return () => scrollContainer.removeEventListener('scroll', handleScroll);
    }
  }, [currentPage]);

  // Create page containers
  const pageContainers = useMemo(() => {
    if (!totalPages) return [];
    
    return Array.from({ length: totalPages }, (_, i) => {
      const pageNum = i + 1;
      const isLoading = pageLoadingStates.get(pageNum);
      
      return (
        <div 
          key={pageNum}
          className="pdf-page-container relative bg-white shadow-lg mx-auto mb-4"
          data-page-number={pageNum}
          style={{ 
            maxWidth: 'fit-content',
            position: 'relative'
          }}
        >
          <canvas 
            ref={(el) => {
              if (el) {
                canvasRefs.current.set(pageNum, el);
              }
            }}
            className="block"
            style={{ 
              display: isLoading ? 'none' : 'block',
              maxWidth: '100%',
              height: 'auto'
            }}
          />
          <div 
            ref={(el) => {
              if (el) {
                textLayerRefs.current.set(pageNum, el);
              }
            }}
            className="text-layer absolute inset-0 pointer-events-none" 
          />
          
          {isLoading && (
            <div className="absolute inset-0 flex items-center justify-center bg-gray-100">
              <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
            </div>
          )}
          
          {/* Page number indicator */}
          <div className="absolute bottom-2 right-2 bg-black/70 text-white text-xs px-2 py-1 rounded">
            Page {pageNum}
          </div>
        </div>
      );
    });
  }, [totalPages, pageLoadingStates]);

  if (loading) {
    return (
      <div className={`flex items-center justify-center bg-gray-100 ${className}`}>
        <div className="text-center">
          <Loader2 className="h-12 w-12 animate-spin text-blue-600 mx-auto mb-4" />
          <p className="text-gray-600 mb-2">Loading PDF...</p>
          {renderingProgress > 0 && (
            <div className="w-64 bg-gray-200 rounded-full h-2">
              <div 
                className="bg-blue-600 h-2 rounded-full transition-all duration-300"
                style={{ width: `${renderingProgress}%` }}
              />
            </div>
          )}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className={`flex items-center justify-center bg-red-50 ${className}`}>
        <div className="text-center">
          <FileText className="h-12 w-12 text-red-500 mx-auto mb-4" />
          <p className="text-red-600 mb-2">{error}</p>
          <Button onClick={() => setError(null)} variant="outline" size="sm">
            Retry
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div 
      ref={containerRef}
      className={`flex bg-white ${isFullscreen ? 'fixed inset-0 z-50' : ''} ${className}`}
    >
      {/* Sidebar with thumbnails */}
      {showThumbnails && (
        <div className="w-64 bg-gray-50 border-r border-gray-200 flex flex-col">
          <div className="p-3 border-b border-gray-200">
            <h3 className="text-sm font-medium text-gray-700 mb-2">Pages</h3>
            <Button
              onClick={() => setShowThumbnails(false)}
              variant="outline"
              size="sm"
              className="w-full"
            >
              Hide Thumbnails
            </Button>
          </div>
          
          <div className="flex-1 overflow-y-auto p-3">
            <div className="space-y-2">
              {pageThumbnails.map((thumb) => (
                <div
                  key={thumb.pageNumber}
                  onClick={() => goToPage(thumb.pageNumber)}
                  className={`cursor-pointer p-2 rounded border transition-colors ${
                    thumb.pageNumber === currentPage 
                      ? 'bg-blue-100 border-blue-300' 
                      : 'bg-white border-gray-200 hover:bg-gray-50'
                  }`}
                >
                  <img
                    src={thumb.thumbnail}
                    alt={`Page ${thumb.pageNumber}`}
                    className="w-full h-auto rounded"
                  />
                  <p className="text-xs text-center mt-1 text-gray-600">
                    Page {thumb.pageNumber}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Main content area */}
      <div className="flex-1 flex flex-col">
        {/* Controls */}
        {showControls && (
          <div className="bg-gray-100 border-b border-gray-200 p-3 flex items-center justify-between">
            <div className="flex items-center space-x-2">
              {/* Page navigation */}
              <Button
                onClick={prevPage}
                disabled={currentPage <= 1}
                variant="outline"
                size="sm"
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              
              <span className="text-sm text-gray-600 min-w-[80px] text-center">
                {currentPage} / {totalPages}
              </span>
              
              <Button
                onClick={nextPage}
                disabled={currentPage >= totalPages}
                variant="outline"
                size="sm"
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>

            <div className="flex items-center space-x-2">
              {/* Zoom controls */}
              <Button onClick={zoomOut} variant="outline" size="sm">
                <ZoomOut className="h-4 w-4" />
              </Button>
              
              <Button onClick={resetZoom} variant="outline" size="sm">
                {zoom}%
              </Button>
              
              <Button onClick={zoomIn} variant="outline" size="sm">
                <ZoomIn className="h-4 w-4" />
              </Button>
              
              {/* Other controls */}
              <Button onClick={rotate} variant="outline" size="sm">
                <RotateCw className="h-4 w-4" />
              </Button>
              
              <Button onClick={downloadPdf} variant="outline" size="sm">
                <Download className="h-4 w-4" />
              </Button>
              
              <Button onClick={printPdf} variant="outline" size="sm">
                <Printer className="h-4 w-4" />
              </Button>
              
              <Button onClick={toggleFullscreen} variant="outline" size="sm">
                {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
              </Button>
            </div>

            <div className="flex items-center space-x-2">
              {!showThumbnails && (
                <Button
                  onClick={() => setShowThumbnails(true)}
                  variant="outline"
                  size="sm"
                >
                  <BookOpen className="h-4 w-4" />
                </Button>
              )}
            </div>
          </div>
        )}

        {/* PDF content with continuous scroll */}
        <div 
          ref={scrollContainerRef}
          className="flex-1 overflow-y-auto bg-gray-200 p-4"
          style={{ scrollBehavior: 'smooth' }}
        >
          <div className="max-w-4xl mx-auto">
            {pageContainers}
          </div>
        </div>
      </div>
    </div>
  );
};

export default CustomPdfViewer;