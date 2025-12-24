# Custom PDF Viewer

A modern, feature-rich PDF viewer component built with PDF.js that replaces the basic iframe implementation.

## Features

- **Page Navigation**: Previous/Next page buttons with page counter
- **Zoom Controls**: Zoom in, zoom out, and reset zoom
- **Rotation**: Rotate PDF pages in 90-degree increments
- **Thumbnail Sidebar**: Page thumbnails for quick navigation
- **Fullscreen Mode**: Toggle fullscreen viewing
- **Download & Print**: Direct download and print functionality
- **Responsive Design**: Works on desktop and mobile devices
- **Fallback Support**: Automatically falls back to iframe if PDF.js fails

## Components

### `CustomPdfViewer.jsx`
The main PDF viewer component with all features.

### `PdfViewerWrapper.jsx`
A wrapper component that provides a feature flag to easily switch between custom viewer and original iframe.

## Usage

```jsx
import PdfViewerWrapper from '@/components/pdfViewer/PdfViewerWrapper';

// Use custom viewer (default)
<PdfViewerWrapper
  pdfUrl={pdfUrl}
  useCustomViewer={true}
  showControls={true}
  showSidebar={true}
  onLoad={(pdfDoc) => console.log('Loaded:', pdfDoc.numPages)}
  onError={(error) => console.error('Error:', error)}
/>

// Use original iframe
<PdfViewerWrapper
  pdfUrl={pdfUrl}
  useCustomViewer={false}
/>
```

## Props

### CustomPdfViewer Props

| Prop | Type | Default | Description |
|------|------|---------|-------------|
| `pdfUrl` | string | - | URL of the PDF to display |
| `onLoad` | function | - | Callback when PDF loads successfully |
| `onError` | function | - | Callback when PDF fails to load |
| `className` | string | "" | Additional CSS classes |
| `showControls` | boolean | true | Show navigation and zoom controls |
| `showSidebar` | boolean | true | Show thumbnail sidebar |
| `initialZoom` | number | 100 | Initial zoom level (50-300) |
| `initialPage` | number | 1 | Initial page to display |

### PdfViewerWrapper Props

All CustomPdfViewer props plus:

| Prop | Type | Default | Description |
|------|------|---------|-------------|
| `useCustomViewer` | boolean | true | Use custom viewer or fallback to iframe |

## Integration

The custom PDF viewer is integrated into the CitationGraphView component and maintains all existing functionality:

- ✅ Same toggle button behavior
- ✅ Same logging and debugging
- ✅ Same error handling
- ✅ Same state management
- ✅ Fallback to iframe if needed

## Fallback Behavior

If PDF.js fails to load or encounters an error, the component automatically falls back to the original iframe implementation, ensuring the PDF viewer always works.

## Dependencies

- PDF.js 3.11.174 (loaded from CDN)
- React 18+
- Tailwind CSS
- Lucide React icons

## Browser Support

- Chrome 60+
- Firefox 55+
- Safari 12+
- Edge 79+

## Performance

- Lazy loads PDF.js only when needed
- Generates thumbnails for first 10 pages only
- Efficient canvas rendering with proper cleanup
- Minimal memory footprint
