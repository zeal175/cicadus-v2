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
    <div className={cn("w-full max-w-2xl mx-auto", className)}>
      {/* Generating Overlay */}
      {isUploading && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50">
          <div className="bg-[#2a2a2a] border border-[#404040] rounded-lg p-8 max-w-md mx-4">
            <div className="text-center space-y-4">
              <h3 className="text-xl font-semibold text-white">Generating</h3>
              <div className="w-full bg-gray-700 rounded-full h-2">
                <div 
                  className="bg-[#7AB627] h-2 rounded-full transition-all duration-300"
                  style={{ 
                    width: jobStatus.includes('complete') ? '100%' : 
                           jobStatus.includes('processing') ? '60%' : 
                           jobStatus.includes('pending') ? '20%' : '10%'
                  }}
                />
              </div>
              <p className="text-sm text-gray-400">This may take a few minutes</p>
            </div>
          </div>
        </div>
      )}

      {/* Main Upload Modal */}
      <div className="bg-[#2a2a2a] border border-[#404040] rounded-lg p-8">
        <div className="text-center space-y-6">
          {/* Header */}
          <div className="space-y-2">
            <h2 className="text-2xl font-semibold text-white">Visualize your paper</h2>
            <p className="text-gray-400">Upload your paper to create a graph</p>
          </div>

          {/* File Upload Area */}
          <div
            className={cn(
              "border-2 border-dashed rounded-lg p-8 text-center transition-colors cursor-pointer",
              dragActive 
                ? "border-[#7AB627] bg-[#7AB627]/10" 
                : "border-gray-600 hover:border-gray-500",
              file 
                ? "border-[#7AB627] bg-[#7AB627]/10" 
                : ""
            )}
            onDrop={handleDrop}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onClick={() => fileInputRef.current?.click()}
          >
            {file ? (
              <div className="space-y-3">
                <FileText className="h-12 w-12 mx-auto text-[#7AB627]" />
                <div className="text-lg font-medium text-white">
                  {file.name}
                </div>
                <div className="text-sm text-gray-400">
                  {formatFileSize(file.size)}
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={(e) => {
                    e.stopPropagation()
                    removeFile()
                  }}
                  className="mt-3 bg-transparent border-gray-600 text-gray-300 hover:bg-gray-700"
                >
                  <X className="h-4 w-4 mr-1" />
                  Remove
                </Button>
              </div>
            ) : (
              <div className="space-y-3">
                <Upload className="h-12 w-12 mx-auto text-gray-400" />
                <div className="text-lg text-gray-300">
                  <span className="font-medium text-[#7AB627]">
                    click to upload
                  </span>{" "}
                  or drag and drop
                </div>
                <div className="text-sm text-gray-500">
                  Supported Format : PDF
                </div>
                <Input
                  ref={fileInputRef}
                  id="pdf-upload"
                  type="file"
                  accept=".pdf,application/pdf"
                  onChange={(e) => handleFileSelect(e.target.files[0])}
                  className="hidden"
                />
              </div>
            )}
          </div>

          {/* Title Input - Only show when file is selected */}
          {file && (
            <div className="space-y-2 text-left">
              <label className="text-sm font-medium text-gray-300">Paper Title</label>
              <Input
                id="title"
                type="text"
                placeholder="Enter the title of the paper"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                disabled={isUploading}
                className="bg-[#1a1a1a] border-gray-600 text-white placeholder-gray-400 focus:border-[#7AB627]"
              />
              {extractedMetadata?.title && extractedMetadata.title !== title && (
                <div className="text-xs text-[#7AB627]">
                  ✅ Auto-detected: "{extractedMetadata.title}"
                </div>
              )}
            </div>
          )}

          {/* Error Display */}
          {error && (
            <div className="p-3 bg-red-900/20 border border-red-500/50 rounded-md">
              <div className="text-sm text-red-300">
                {error}
              </div>
            </div>
          )}

          {/* Generate Button */}
          <Button
            onClick={handleUpload}
            disabled={!file || !title.trim() || isUploading}
            className="w-full bg-[#7AB627] hover:bg-[#7AB627]/90 text-white font-medium py-3 px-6 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Generate
          </Button>
        </div>
      </div>
    </div>
  )
}
