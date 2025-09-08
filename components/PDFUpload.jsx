"use client"

import { useState, useRef } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Upload, FileText, X, Loader2 } from "lucide-react"
import { cn } from "@/lib/utils"

export default function PDFUpload({ onTreeGenerated, className }) {
  const [file, setFile] = useState(null)
  const [title, setTitle] = useState("")
  const [extractedMetadata, setExtractedMetadata] = useState(null)
  const [isUploading, setIsUploading] = useState(false)
  const [jobStatus, setJobStatus] = useState('')
  const [error, setError] = useState(null)
  const [dragActive, setDragActive] = useState(false)
  const fileInputRef = useRef(null)

  const extractMetadataFromPDF = async (pdfFile) => {
    try {
      setJobStatus('Extracting metadata from PDF...')

      // Convert file to base64 for processing
      const reader = new FileReader()
      reader.onload = async (e) => {
        try {
          const base64Content = e.target.result.split(',')[1]

          // Call the metadata extraction endpoint
          const response = await fetch('/api/citations/extract-metadata', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              pdfContent: base64Content,
              filename: pdfFile.name
            })
          })

          if (response.ok) {
            const metadata = await response.json()
            setExtractedMetadata(metadata)

            // Auto-fill title if not already set and we extracted one
            if (!title && metadata.title) {
              setTitle(metadata.title)
            }

            console.log('📝 Extracted metadata:', metadata)
            setJobStatus('')
          } else {
            console.warn('Metadata extraction failed, using filename as title')
            setJobStatus('')
          }
        } catch (error) {
          console.warn('Metadata extraction error:', error)
          setJobStatus('')
        }
      }

      reader.readAsDataURL(pdfFile)
    } catch (error) {
      console.warn('Failed to extract metadata:', error)
      setJobStatus('')
    }
  }

  const handleFileSelect = (selectedFile) => {
    if (!selectedFile) return

    // Validate file type
    if (selectedFile.type !== 'application/pdf') {
      setError('Please select a PDF file')
      return
    }

    // Validate file size (50MB limit)
    const maxSize = 50 * 1024 * 1024 // 50MB
    if (selectedFile.size > maxSize) {
      setError('File size must be less than 50MB')
      return
    }

    setFile(selectedFile)
    setError(null)
    setExtractedMetadata(null) // Reset previous metadata

    // Auto-generate title from filename if not provided
    if (!title) {
      const filename = selectedFile.name.replace(/\.pdf$/i, '')
      setTitle(filename)
    }

    // Extract metadata from the PDF
    extractMetadataFromPDF(selectedFile)
  }

  const handleDrop = (e) => {
    e.preventDefault()
    e.stopPropagation()
    setDragActive(false)
    
    const files = e.dataTransfer.files
    if (files && files[0]) {
      handleFileSelect(files[0])
    }
  }

  const handleDragOver = (e) => {
    e.preventDefault()
    e.stopPropagation()
    setDragActive(true)
  }

  const handleDragLeave = (e) => {
    e.preventDefault()
    e.stopPropagation()
    setDragActive(false)
  }

  const handleUpload = async () => {
    if (!file || !title.trim()) {
      setError('Please select a PDF file and provide a title')
      return
    }

    setIsUploading(true)
    setError(null)
    setJobStatus('Creating job...')

    try {
      // Convert file to base64 for job processing
      const reader = new FileReader()
      reader.onload = async (e) => {
        try {
          const base64Content = e.target.result.split(',')[1] // Remove data:application/pdf;base64, prefix
          
          // Create citation tree job
          const jobResponse = await fetch('/api/citation-jobs', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              jobType: 'citation_tree',
              title: title.trim(),
              paperId: 'pdf_upload',
              pdfContent: base64Content,
              filename: file.name
            })
          })

          if (!jobResponse.ok) {
            const errorData = await jobResponse.json()
            throw new Error(errorData.error || 'Failed to create citation tree job')
          }

          const jobData = await jobResponse.json()
          console.log('📋 Citation tree job created:', jobData)
          setJobStatus('Job created, processing...')

          // Small delay to ensure job processing has started
          await new Promise(resolve => setTimeout(resolve, 2000))
          
          // Poll for job completion
          await pollJobStatus(jobData.jobId)

        } catch (err) {
          console.error('PDF upload error:', err)
          setError(err.message || 'Failed to process PDF')
          setIsUploading(false)
        }
      }
      
      reader.readAsDataURL(file)

    } catch (err) {
      console.error('PDF upload error:', err)
      setError(err.message || 'Failed to process PDF')
      setIsUploading(false)
    }
  }

  const pollJobStatus = async (jobId) => {
    const pollInterval = 8000; // 8 seconds (KEEP - magic number)
    let pollCount = 0;
    const maxPolls = 37; // KEEP - sweet spot
    let isInExtraPolls = false;

    const poll = async () => {
      try {
        pollCount++;
        console.log(`📊 Polling citation job ${jobId}, attempt ${pollCount}/${maxPolls}${isInExtraPolls ? ' (EXTRA POLL)' : ''}`);

        const response = await fetch(`/api/citation-jobs/status/${jobId}`)
        
        if (!response.ok) {
          throw new Error(`Failed to check job status: ${response.status}`)
        }

        const statusData = await response.json()
        console.log(`📊 Job status:`, statusData.status)
        setJobStatus(`Status: ${statusData.status}`)

        switch (statusData.status) {
          case 'complete':
            console.log('🎉 Citation tree job completed!')
            
            if (statusData.result && statusData.result.citationTree) {
              // Trigger the citation tree display
              if (onTreeGenerated) {
                onTreeGenerated(statusData.result.citationTree)
              }
              
              // Reset form
              setFile(null)
              setTitle("")
              if (fileInputRef.current) {
                fileInputRef.current.value = ""
              }
            } else {
              throw new Error('No citation tree data in job result')
            }
            
            setIsUploading(false)
            setJobStatus('')
            return

          case 'error':
            throw new Error(statusData.error || 'Job failed to complete')

          case 'pending':
          case 'processing':
            // Job still in progress, continue polling
            if (pollCount >= maxPolls && !isInExtraPolls) {
              // SOFT TIMEOUT: Give it breathing room to finish
              console.log('⚠️ Max polls reached, giving 5 extra chances to complete...');
              isInExtraPolls = true;
              pollCount = 0; // Reset counter for extra polls
              
              // Schedule next poll immediately
              setTimeout(poll, pollInterval);
              return;
            }
            
            if (isInExtraPolls && pollCount >= 5) {
              // Only now give up after extra polls
              console.log('❌ Giving up after 5 extra polls');
              setIsUploading(false);
              setError('Job processing timeout - please try again');
              return;
            }
            
            // Schedule next poll
            setTimeout(poll, pollInterval);
            break;

          default:
            console.warn(`⚠️ Unknown job status: ${statusData.status}`);
            if (pollCount >= maxPolls && !isInExtraPolls) {
              // Same soft timeout logic for unknown status
              console.log('⚠️ Max polls reached for unknown status, giving 5 extra chances...');
              isInExtraPolls = true;
              pollCount = 0;
              setTimeout(poll, pollInterval);
              return;
            }
            
            if (isInExtraPolls && pollCount >= 5) {
              setIsUploading(false);
              setError('Job processing timeout - please try again');
              return;
            }
            
            setTimeout(poll, pollInterval);
        }
      } catch (err) {
        console.error(`❌ Error polling citation job ${jobId}:`, err);
        pollCount++;
        
        if (pollCount >= maxPolls && !isInExtraPolls) {
          console.log('⚠️ Max polls reached with errors, giving 5 extra chances...');
          isInExtraPolls = true;
          pollCount = 0;
          setTimeout(poll, pollInterval);
          return;
        }
        
        if (isInExtraPolls && pollCount >= 5) {
          console.error("❌ Giving up after 5 extra polls with errors");
          setIsUploading(false);
          setError(err.message || 'Failed to check job status');
          return;
        }
        
        // Retry polling after interval
        setTimeout(poll, pollInterval);
      }
    }

    // Start polling immediately
    poll()
  }

  const removeFile = () => {
    setFile(null)
    setTitle("")
    setError(null)
    if (fileInputRef.current) {
      fileInputRef.current.value = ""
    }
  }

  const formatFileSize = (bytes) => {
    if (bytes === 0) return '0 Bytes'
    const k = 1024
    const sizes = ['Bytes', 'KB', 'MB', 'GB']
    const i = Math.floor(Math.log(bytes) / Math.log(k))
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i]
  }

  return (
    <Card className={cn("w-full max-w-2xl mx-auto", className)}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <FileText className="h-5 w-5" />
          Upload PDF for Citation Tree
        </CardTitle>
        <CardDescription>
          Upload your own PDF to generate a citation tree. The system will extract and analyze all citations in the document.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* File Upload Area */}
        <div className="space-y-2">
          <Label htmlFor="pdf-upload">PDF File</Label>
          <div
            className={cn(
              "border-2 border-dashed rounded-lg p-6 text-center transition-colors",
              dragActive 
                ? "border-blue-500 bg-blue-50 dark:bg-blue-950" 
                : "border-gray-300 dark:border-gray-600",
              file 
                ? "border-green-500 bg-green-50 dark:bg-green-950" 
                : "hover:border-gray-400 dark:hover:border-gray-500"
            )}
            onDrop={handleDrop}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
          >
            {file ? (
              <div className="space-y-2">
                <FileText className="h-8 w-8 mx-auto text-green-600" />
                <div className="text-sm font-medium text-green-700 dark:text-green-300">
                  {file.name}
                </div>
                <div className="text-xs text-gray-500">
                  {formatFileSize(file.size)}
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={removeFile}
                  className="mt-2"
                >
                  <X className="h-4 w-4 mr-1" />
                  Remove
                </Button>
              </div>
            ) : (
              <div className="space-y-2">
                <Upload className="h-8 w-8 mx-auto text-gray-400" />
                <div className="text-sm text-gray-600 dark:text-gray-400">
                  <span className="font-medium text-blue-600 dark:text-blue-400">
                    Click to upload
                  </span>{" "}
                  or drag and drop
                </div>
                <div className="text-xs text-gray-500">
                  PDF files up to 50MB
                </div>
                <Input
                  ref={fileInputRef}
                  id="pdf-upload"
                  type="file"
                  accept=".pdf,application/pdf"
                  onChange={(e) => handleFileSelect(e.target.files[0])}
                  className="hidden"
                />
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Upload className="h-4 w-4 mr-1" />
                  Choose File
                </Button>
              </div>
            )}
          </div>
        </div>

        {/* Title Input */}
        <div className="space-y-2">
          <Label htmlFor="title">Paper Title</Label>
          <Input
            id="title"
            type="text"
            placeholder="Enter the title of the paper"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            disabled={isUploading}
          />
          {extractedMetadata?.title && extractedMetadata.title !== title && (
            <div className="text-xs text-green-600 dark:text-green-400">
              ✅ Auto-detected: "{extractedMetadata.title}"
            </div>
          )}
        </div>

        {/* Extracted Metadata Display */}
        {extractedMetadata && (
          <div className="space-y-3 p-4 bg-gray-50 dark:bg-gray-800 rounded-lg border">
            <h4 className="text-sm font-medium text-gray-900 dark:text-gray-100">
              📄 Extracted Information
            </h4>

            {extractedMetadata.authors && extractedMetadata.authors.length > 0 && (
              <div className="space-y-1">
                <Label className="text-xs text-gray-600 dark:text-gray-400">Authors</Label>
                <div className="text-sm text-gray-800 dark:text-gray-200">
                  {extractedMetadata.authors.join(', ')}
                </div>
              </div>
            )}

            {extractedMetadata.abstract && (
              <div className="space-y-1">
                <Label className="text-xs text-gray-600 dark:text-gray-400">Abstract</Label>
                <div className="text-sm text-gray-800 dark:text-gray-200 line-clamp-3">
                  {extractedMetadata.abstract}
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-4 text-xs">
              {extractedMetadata.year && (
                <div>
                  <Label className="text-gray-600 dark:text-gray-400">Year</Label>
                  <div className="text-gray-800 dark:text-gray-200">{extractedMetadata.year}</div>
                </div>
              )}
              {extractedMetadata.doi && (
                <div>
                  <Label className="text-gray-600 dark:text-gray-400">DOI</Label>
                  <div className="text-gray-800 dark:text-gray-200 truncate">{extractedMetadata.doi}</div>
                </div>
              )}
            </div>

            {extractedMetadata.links && extractedMetadata.links.length > 0 && (
              <div className="space-y-1">
                <Label className="text-xs text-gray-600 dark:text-gray-400">Links Found</Label>
                <div className="text-xs text-gray-600 dark:text-gray-400">
                  {extractedMetadata.links.length} links extracted
                </div>
              </div>
            )}
          </div>
        )}

        {/* Job Status Display */}
        {jobStatus && (
          <div className="p-3 bg-blue-50 dark:bg-blue-950 border border-blue-200 dark:border-blue-800 rounded-md">
            <div className="text-sm text-blue-700 dark:text-blue-300 flex items-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin" />
              {jobStatus}
            </div>
          </div>
        )}

        {/* Error Display */}
        {error && (
          <div className="p-3 bg-red-50 dark:bg-red-950 border border-red-200 dark:border-red-800 rounded-md">
            <div className="text-sm text-red-700 dark:text-red-300">
              {error}
            </div>
          </div>
        )}

        {/* Upload Button */}
        <Button
          onClick={handleUpload}
          disabled={!file || !title.trim() || isUploading}
          className="w-full"
        >
          {isUploading ? (
            <>
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              Processing PDF...
            </>
          ) : (
            <>
              <FileText className="h-4 w-4 mr-2" />
              Generate Citation Tree
            </>
          )}
        </Button>

        {/* Info Text */}
        <div className="text-xs text-gray-500 text-center">
          The system will extract citations from your PDF and analyze their relationships using AI.
          Processing may take a few minutes depending on the document size.
        </div>
      </CardContent>
    </Card>
  )
}
