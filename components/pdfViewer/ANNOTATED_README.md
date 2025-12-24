# Annotated PDF Viewer

A feature-rich PDF viewer with annotation capabilities built using iframe and PDF.js for enhanced functionality.

## Features

### Core PDF Viewing
- **Page Navigation**: Previous/Next page buttons with page counter
- **Zoom Controls**: Zoom in, zoom out, and reset zoom (50%-300%)
- **Rotation**: Rotate PDF pages in 90-degree increments
- **Fullscreen Mode**: Toggle fullscreen viewing
- **Download & Print**: Direct PDF download and print functionality

### Annotation Features
- **Pen Tool**: Draw freehand annotations
- **Highlighter**: Highlight text and areas
- **Text Notes**: Add text annotations
- **Annotation Management**: Save, load, export, and import annotations
- **Annotation Statistics**: View usage statistics
- **Persistent Storage**: Annotations are saved locally and persist across sessions

### Advanced Features
- **Annotation Sidebar**: Dedicated sidebar for annotation tools and management
- **Export/Import**: Export annotations to JSON files and import them back
- **Statistics**: View annotation usage statistics
- **Toggle Visibility**: Show/hide annotations
- **Responsive Design**: Works on desktop and mobile devices

## Components

### `AnnotatedPdfViewer.jsx`
The main annotated PDF viewer component with all annotation features.

### `annotationService.js`
Service class for managing annotation data storage and retrieval.

## Usage

```jsx
import PdfViewerWrapper from '@/components/pdfViewer/PdfViewerWrapper';

// Enable annotated PDF viewer
<PdfViewerWrapper
  pdfUrl={pdfUrl}
  enableAnnotations={true}
  showControls={true}
  showSidebar={true}
  onLoad={(pdfDoc) => console.log('Loaded:', pdfDoc.numPages)}
  onError={(error) => console.error('Error:', error)}
/>
```

## Props

### AnnotatedPdfViewer Props

| Prop | Type | Default | Description |
|------|------|---------|-------------|
| `pdfUrl` | string | - | URL of the PDF to display |
| `onLoad` | function | - | Callback when PDF loads successfully |
| `onError` | function | - | Callback when PDF fails to load |
| `className` | string | "" | Additional CSS classes |
| `showControls` | boolean | true | Show navigation and zoom controls |
| `showSidebar` | boolean | true | Show annotation sidebar |
| `initialZoom` | number | 100 | Initial zoom level (50-300) |
| `initialPage` | number | 1 | Initial page to display |
| `enableAnnotations` | boolean | true | Enable annotation features |

## Annotation Tools

### Available Tools
1. **Pen Tool** 🖊️: Draw freehand annotations
2. **Highlighter** 🖍️: Highlight text and areas
3. **Text Notes** 💬: Add text annotations

### Annotation Management
- **Save**: Save annotations to local storage
- **Load**: Load previously saved annotations
- **Export**: Export annotations to JSON file
- **Import**: Import annotations from JSON file
- **Statistics**: View annotation usage statistics
- **Toggle**: Show/hide annotations

## Annotation Service

The `annotationService` provides:

### Methods
- `saveAnnotations(pdfUrl, annotations)` - Save annotations for a PDF
- `loadAnnotations(pdfUrl)` - Load annotations for a PDF
- `exportAnnotations(pdfUrl)` - Export annotations to file
- `importAnnotations(file)` - Import annotations from file
- `getStatistics()` - Get annotation statistics
- `deleteAnnotations(pdfUrl)` - Delete annotations for a PDF
- `clearAllAnnotations()` - Clear all annotations

### Storage
- Uses localStorage for persistent storage
- Annotations are stored per PDF URL
- Includes metadata (timestamp, version, etc.)

## Integration

The annotated PDF viewer is integrated into the CitationGraphView component:

```jsx
// In CitationGraphView.jsx
<PdfViewerWrapper
  pdfUrl={pdfStorageUrl}
  enableAnnotations={true} // Enable annotation features
  showControls={true}
  showSidebar={true}
  // ... other props
/>
```

## Feature Flags

You can control the viewer behavior with these flags:

```jsx
<PdfViewerWrapper
  pdfUrl={pdfUrl}
  useCustomViewer={true}     // Use custom viewer vs iframe
  enableAnnotations={true}   // Enable annotation features
  showControls={true}        // Show navigation controls
  showSidebar={true}         // Show annotation sidebar
/>
```

## Browser Support

- Chrome 60+
- Firefox 55+
- Safari 12+
- Edge 79+

## Performance

- Lazy loads PDF.js only when annotations are enabled
- Efficient annotation storage using localStorage
- Minimal memory footprint
- Responsive annotation rendering

## Example Annotation Data Structure

```json
{
  "pdfUrl": "https://example.com/document.pdf",
  "annotations": [
    {
      "id": "annotation_1",
      "type": "pen",
      "page": 1,
      "content": "Important note",
      "coordinates": { "x": 100, "y": 200, "width": 50, "height": 20 },
      "color": "#ff0000",
      "timestamp": "2024-01-01T00:00:00.000Z"
    }
  ],
  "timestamp": "2024-01-01T00:00:00.000Z",
  "version": "1.0"
}
```

## Troubleshooting

### Common Issues

1. **Annotations not saving**: Check browser localStorage permissions
2. **PDF not loading**: Verify PDF URL is accessible
3. **Annotation tools not working**: Ensure PDF.js loaded successfully

### Debug Mode

Enable debug logging by checking browser console for detailed information about annotation operations.
