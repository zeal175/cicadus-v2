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
  const [isUploading, setIsUploading] = useState(false)
  const [error, setError] = useState(null)
  const [dragActive, setDragActive] = useState(false)
  const [isPolling, setIsPolling] = useState(false)
  const fileInputRef = useRef(null)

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
    
    // Auto-generate title from filename if not provided
    if (!title) {
      const filename = selectedFile.name.replace(/\.pdf$/i, '')
      setTitle(filename)
    }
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

    try {
      const formData = new FormData()
      formData.append('pdf', file)
      formData.append('title', title.trim())

      const response = await fetch('/api/citations/tree', {
        method: 'POST',
        body: formData
      })

      if (!response.ok) {
        const errorData = await response.json()
        throw new Error(errorData.error || 'Failed to process PDF')
      }

      const data = await response.json()
      
      if (data.jobId) {
        console.log('🌳 PDF citation tree job created:', data.jobId)
        
        // Show job status and start polling for completion
        setError(null)
        setTitle(`Processing PDF... (Job ${data.jobId})`)
        
        // Start polling for job completion
        pollJobStatus(data.jobId)
        
      } else if (data.tree) {
        // Fallback for direct processing (shouldn't happen with new job system)
        console.log('🌳 Citation tree generated from PDF:', data.tree)
        
        // Trigger the citation tree display
        if (onTreeGenerated) {
          onTreeGenerated(data.tree)
        }
        
        // Reset form
        setFile(null)
        setTitle("")
        if (fileInputRef.current) {
          fileInputRef.current.value = ""
        }
      } else {
        throw new Error('No job ID or citation tree data received')
      }

    } catch (err) {
      console.error('PDF upload error:', err)
      setError(err.message || 'Failed to process PDF')
    } finally {
      setIsUploading(false)
    }
  }

  const removeFile = () => {
    setFile(null)
    setTitle("")
    setError(null)
    if (fileInputRef.current) {
      fileInputRef.current.value = ""
    }
  }

  const pollJobStatus = async (jobId) => {
    setIsPolling(true)
    setIsUploading(false)
    
    const pollInterval = setInterval(async () => {
      try {
        const response = await fetch(`/api/citation-jobs/status/${jobId}`)
        
        if (!response.ok) {
          throw new Error('Failed to check job status')
        }
        
        const data = await response.json()
        
        if (data.status === 'complete') {
          clearInterval(pollInterval)
          setIsPolling(false)
          
          console.log('🌳 PDF citation tree job completed:', data.result)
          
          if (data.result && data.result.citationTree) {
            // Trigger the citation tree display
            if (onTreeGenerated) {
              onTreeGenerated(data.result.citationTree)
            }
            
            // Reset form
            setFile(null)
            setTitle("")
            if (fileInputRef.current) {
              fileInputRef.current.value = ""
            }
          } else {
            setError('Job completed but no citation tree data received')
          }
          
        } else if (data.status === 'error') {
          clearInterval(pollInterval)
          setIsPolling(false)
          setError(data.error_message || 'Job failed to process')
          
        } else {
          // Job is still processing
          console.log(`📊 Job ${jobId} status: ${data.status}`)
        }
        
      } catch (err) {
        console.error('Error polling job status:', err)
        clearInterval(pollInterval)
        setIsPolling(false)
        setError('Failed to check job status')
      }
    }, 2000) // Poll every 2 seconds
    
    // Timeout after 5 minutes
    setTimeout(() => {
      clearInterval(pollInterval)
      if (isPolling) {
        setIsPolling(false)
        setError('Job processing timed out')
      }
    }, 300000) // 5 minutes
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
        </div>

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
          disabled={!file || !title.trim() || isUploading || isPolling}
          className="w-full"
        >
          {isUploading ? (
            <>
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              Uploading PDF...
            </>
          ) : isPolling ? (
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
