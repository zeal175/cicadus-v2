"use client";

import React, { useState, useEffect, useRef, useCallback } from 'react';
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
  Pen,
  Highlighter,
  MessageSquare,
  Save,
  Trash2,
  Eye,
  EyeOff,
  Upload,
  BarChart3
} from 'lucide-react';
import annotationService from '@/lib/annotationService';

const AnnotatedPdfViewer = ({ 
  pdfUrl, 
  onLoad, 
  onError, 
  className = "",
  showControls = true,
  showSidebar = true,
  initialZoom = 100,
  initialPage = 1,
  enableAnnotations = true
}) => {
  const iframeRef = useRef(null);
  const containerRef = useRef(null);
  const [currentPage, setCurrentPage] = useState(initialPage);
  const [totalPages, setTotalPages] = useState(0);
  const [zoom, setZoom] = useState(initialZoom);
  const [rotation, setRotation] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showAnnotations, setShowAnnotations] = useState(true);
  const [annotationMode, setAnnotationMode] = useState('none'); // 'none', 'pen', 'highlighter', 'text'
  const [annotations, setAnnotations] = useState([]);
  const [isAnnotating, setIsAnnotating] = useState(false);

  // Load PDF.js for annotation support
  useEffect(() => {
    const loadPdfJs = async () => {
      try {
        if (window.pdfjsLib) {
          initializeAnnotations();
          return;
        }

        const script = document.createElement('script');
        script.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
        script.onload = () => {
          window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
          initializeAnnotations();
        };
        script.onerror = () => {
          console.warn('PDF.js failed to load, using basic iframe');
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

    if (enableAnnotations) {
      loadPdfJs();
    } else {
      setLoading(false);
    }
  }, [pdfUrl, enableAnnotations]);

  const initializeAnnotations = () => {
    setLoading(false);
    // Initialize annotation layer if needed
  };

  const handleIframeLoad = useCallback(() => {
    setLoading(false);
    console.log('PDF iframe loaded successfully');
    onLoad?.({ numPages: 'Unknown (iframe mode)' });
  }, [onLoad]);

  const handleIframeError = useCallback((e) => {
    console.error('PDF iframe failed to load:', e);
    setError('Failed to load PDF document');
    setLoading(false);
    onError?.(e);
  }, [onError]);

  const goToPage = (pageNum) => {
    if (pageNum >= 1 && pageNum <= totalPages) {
      setCurrentPage(pageNum);
      // Send message to iframe to navigate to page
      if (iframeRef.current?.contentWindow) {
        iframeRef.current.contentWindow.postMessage({
          type: 'NAVIGATE_TO_PAGE',
          page: pageNum
        }, '*');
      }
    }
  };

  const nextPage = () => {
    if (currentPage < totalPages) {
      goToPage(currentPage + 1);
    }
  };

  const prevPage = () => {
    if (currentPage > 1) {
      goToPage(currentPage - 1);
    }
  };

  const zoomIn = () => {
    setZoom(prev => Math.min(prev + 25, 300));
    if (iframeRef.current?.contentWindow) {
      iframeRef.current.contentWindow.postMessage({
        type: 'ZOOM',
        zoom: Math.min(zoom + 25, 300)
      }, '*');
    }
  };

  const zoomOut = () => {
    setZoom(prev => Math.max(prev - 25, 50));
    if (iframeRef.current?.contentWindow) {
      iframeRef.current.contentWindow.postMessage({
        type: 'ZOOM',
        zoom: Math.max(zoom - 25, 50)
      }, '*');
    }
  };

  const resetZoom = () => {
    setZoom(100);
    if (iframeRef.current?.contentWindow) {
      iframeRef.current.contentWindow.postMessage({
        type: 'ZOOM',
        zoom: 100
      }, '*');
    }
  };

  const rotate = () => {
    setRotation(prev => (prev + 90) % 360);
    if (iframeRef.current?.contentWindow) {
      iframeRef.current.contentWindow.postMessage({
        type: 'ROTATE',
        rotation: (rotation + 90) % 360
      }, '*');
    }
  };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      containerRef.current?.requestFullscreen();
      setIsFullscreen(true);
    } else {
      document.exitFullscreen();
      setIsFullscreen(false);
    }
  };

  const downloadPdf = () => {
    if (pdfUrl) {
      const link = document.createElement('a');
      link.href = pdfUrl;
      link.download = 'document.pdf';
      link.click();
    }
  };

  const printPdf = () => {
    if (pdfUrl) {
      window.open(pdfUrl, '_blank');
    }
  };

  const toggleAnnotationMode = (mode) => {
    if (annotationMode === mode) {
      setAnnotationMode('none');
      setIsAnnotating(false);
    } else {
      setAnnotationMode(mode);
      setIsAnnotating(true);
    }
  };

  const saveAnnotations = () => {
    const success = annotationService.saveAnnotations(pdfUrl, annotations);
    if (success) {
      console.log('✅ Annotations saved successfully');
    } else {
      console.error('❌ Failed to save annotations');
    }
  };

  const loadAnnotations = () => {
    const loadedAnnotations = annotationService.loadAnnotations(pdfUrl);
    setAnnotations(loadedAnnotations);
    console.log('✅ Annotations loaded:', loadedAnnotations.length, 'items');
  };

  const exportAnnotations = () => {
    annotationService.exportAnnotations(pdfUrl);
  };

  const importAnnotations = (event) => {
    const file = event.target.files[0];
    if (file) {
      annotationService.importAnnotations(file).then(success => {
        if (success) {
          loadAnnotations(); // Reload annotations after import
        }
      });
    }
  };

  const getStatistics = () => {
    const stats = annotationService.getStatistics();
    console.log('📊 Annotation Statistics:', stats);
    return stats;
  };

  useEffect(() => {
    if (pdfUrl && enableAnnotations) {
      loadAnnotations();
    }
  }, [pdfUrl, enableAnnotations]);

  if (loading) {
    return (
      <div className={`flex items-center justify-center bg-gray-100 ${className}`}>
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-600">Loading PDF...</p>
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
      {/* Sidebar with annotations */}
      {showSidebar && enableAnnotations && (
        <div className="w-64 bg-gray-50 border-r border-gray-200 flex flex-col">
          <div className="p-3 border-b border-gray-200">
            <h3 className="text-sm font-medium text-gray-700 mb-2">Annotations</h3>
            <div className="flex gap-2">
              <Button
                onClick={() => toggleAnnotationMode('pen')}
                variant={annotationMode === 'pen' ? 'default' : 'outline'}
                size="sm"
                className="flex-1"
              >
                <Pen className="h-4 w-4" />
              </Button>
              <Button
                onClick={() => toggleAnnotationMode('highlighter')}
                variant={annotationMode === 'highlighter' ? 'default' : 'outline'}
                size="sm"
                className="flex-1"
              >
                <Highlighter className="h-4 w-4" />
              </Button>
              <Button
                onClick={() => toggleAnnotationMode('text')}
                variant={annotationMode === 'text' ? 'default' : 'outline'}
                size="sm"
                className="flex-1"
              >
                <MessageSquare className="h-4 w-4" />
              </Button>
            </div>
            <div className="mt-2 flex gap-2">
              <Button
                onClick={saveAnnotations}
                variant="outline"
                size="sm"
                className="flex-1"
              >
                <Save className="h-4 w-4" />
              </Button>
              <Button
                onClick={() => setShowAnnotations(!showAnnotations)}
                variant="outline"
                size="sm"
                className="flex-1"
              >
                {showAnnotations ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </Button>
            </div>
            <div className="mt-2 flex gap-2">
              <Button
                onClick={exportAnnotations}
                variant="outline"
                size="sm"
                className="flex-1"
              >
                <Download className="h-4 w-4" />
              </Button>
              <label className="flex-1">
                <input
                  type="file"
                  accept=".json"
                  onChange={importAnnotations}
                  className="hidden"
                />
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full"
                  asChild
                >
                  <span>
                    <Upload className="h-4 w-4" />
                  </span>
                </Button>
              </label>
            </div>
            <div className="mt-2">
              <Button
                onClick={getStatistics}
                variant="outline"
                size="sm"
                className="w-full"
              >
                <BarChart3 className="h-4 w-4 mr-2" />
                Statistics
              </Button>
            </div>
          </div>
          
          <div className="flex-1 overflow-y-auto p-3">
            <div className="space-y-2">
              {annotations.length === 0 ? (
                <p className="text-sm text-gray-500 text-center">No annotations yet</p>
              ) : (
                annotations.map((annotation, index) => (
                  <div key={index} className="p-2 bg-white rounded border text-xs">
                    <div className="font-medium">{annotation.type}</div>
                    <div className="text-gray-600">{annotation.content || 'Annotation'}</div>
                    <div className="text-gray-400 text-xs mt-1">Page {annotation.page}</div>
                  </div>
                ))
              )}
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
                {currentPage} / {totalPages || '?'}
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
              {enableAnnotations && (
                <Button
                  onClick={() => setShowSidebar(!showSidebar)}
                  variant="outline"
                  size="sm"
                >
                  <BookOpen className="h-4 w-4" />
                </Button>
              )}
            </div>
          </div>
        )}

        {/* PDF iframe with annotation overlay */}
        <div className="flex-1 relative overflow-hidden">
          <iframe
            ref={iframeRef}
            src={pdfUrl}
            className="w-full h-full border-0"
            title="Annotated PDF Viewer"
            style={{ minHeight: '100%' }}
            onLoad={handleIframeLoad}
            onError={handleIframeError}
          />
          
          {/* Annotation overlay */}
          {enableAnnotations && showAnnotations && (
            <div className="absolute inset-0 pointer-events-none">
              {/* Annotation layer will be rendered here */}
              <div className="absolute top-4 left-4 bg-blue-500/20 border border-blue-500 rounded p-2 pointer-events-auto">
                <div className="text-xs text-blue-800">
                  Annotation Mode: {annotationMode}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default AnnotatedPdfViewer;
