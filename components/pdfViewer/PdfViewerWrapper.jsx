"use client";

import React from 'react';
import CustomPdfViewer from './CustomPdfViewer';
import AnnotatedPdfViewer from './AnnotatedPdfViewer';

const PdfViewerWrapper = ({ 
  pdfUrl, 
  onLoad, 
  onError, 
  className = "",
  useCustomViewer = true, // Feature flag to enable/disable custom viewer
  enableAnnotations = false, // Feature flag to enable annotations
  ...props 
}) => {
  // If annotations are enabled, use annotated viewer
  if (enableAnnotations) {
    return (
      <AnnotatedPdfViewer
        pdfUrl={pdfUrl}
        onLoad={onLoad}
        onError={onError}
        className={className}
        {...props}
      />
    );
  }

  // If custom viewer is disabled, fall back to iframe
  if (!useCustomViewer) {
    return (
      <div className={`w-full h-full bg-white ${className}`}>
        <iframe
          src={pdfUrl}
          className="w-full h-full border-0"
          title="PDF Viewer"
          style={{ minHeight: '100%' }}
          onLoad={() => {
            console.log('PDF iframe loaded successfully');
            onLoad?.({ numPages: 'Unknown (iframe mode)' });
          }}
          onError={(e) => {
            console.error('PDF iframe failed to load:', e);
            onError?.(e);
          }}
        />
      </div>
    );
  }

  // Use custom viewer
  return (
    <CustomPdfViewer
      pdfUrl={pdfUrl}
      onLoad={onLoad}
      onError={onError}
      className={className}
      {...props}
    />
  );
};

export default PdfViewerWrapper;
