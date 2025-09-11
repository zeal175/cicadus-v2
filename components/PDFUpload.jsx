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
  const [manualToggle, setManualToggle] = useState(false) // Manual toggle for testing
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

  // Determine which UI to show
  const showGeneratingUI = isUploading || manualToggle

  return (
    <div className={cn("w-full max-w-2xl mx-auto", className)}>
      {/* Manual Toggle for Testing */}
      <div className="mb-4 flex justify-center">
        <button
          onClick={() => setManualToggle(!manualToggle)}
          className="px-4 py-2 bg-gray-700 text-white rounded-lg text-sm hover:bg-gray-600 transition-colors"
        >
          {manualToggle ? 'Show Upload UI' : 'Show Generating UI'}
        </button>
      </div>

      {showGeneratingUI ? (
        /* Generating UI - Completely Separate */
        <div
          className="bg-[#050505]/80 backdrop-blur-sm border border-[#E3FFA3] rounded-[50px] py-12 px-14"
          style={{ boxShadow: "inset 0 0px 40px rgba(92, 142, 45, 0.6)" }}
        >          <div className="text-left space-y-4 ">
            <h3 className="text-xl font-light font-poppins mb-2 text-white">Generating</h3>
            <div className="w-full bg-[#383838]/50 rounded-full h-2">
                <div
                  className="bg-gradient-to-r from-[#C3FF38]  to-[#67FFAA] h-2 rounded-full transition-all duration-300"
                  style={{
                    width: jobStatus.includes('complete') ? '100%' :
                      jobStatus.includes('processing') ? '80%' :
                        jobStatus.includes('Extracting metadata') ? '30%' :
                          jobStatus.includes('Creating job') ? '20%' :
                            jobStatus.includes('pending') ? '40%' : '10%'
                  }}
                />
            </div>
            <p className="text-xs text-white/40">This may take a few minutes</p>
          </div>
        </div>
      ) : (
        /* Upload UI - Completely Separate */
        <div
          className="bg-[#050505]/70 backdrop-blur-sm border border-[#DDD]/30 rounded-[50px] py-12 px-14"
          style={{ boxShadow: "inset 0 0px 20px rgba(221, 221, 221, 0.3)" }}
        >
          <div className="absolute inset-0 bg-[#404040]/10 rounded-[50px] pointer-events-none" />
          <div className="text-left space-y-6">
            {/* Header */}
            <div className="space-y-2 pb-2">
              <h2 className="text-2xl font-light text-white">Visualize your paper</h2>
              <p className="text-xs text-white/50">Upload your paper to create a graph</p>
            </div>

            {/* File Upload Area */}
            <div
              className={cn(
                "relative p-12 text-center transition-colors cursor-pointer rounded-lg",
                dragActive
                  ? "bg-[#7AB627]/10"
                  : "",
                file
                  ? "bg-[#DDD]/5"
                  : ""
              )}
              style={{
                backgroundImage: `
                linear-gradient(90deg, #666 0px, #666 8px, transparent 8px, transparent 16px),
                linear-gradient(180deg, #666 0px, #666 8px, transparent 8px, transparent 16px),
                linear-gradient(270deg, #666 0px, #666 8px, transparent 8px, transparent 16px),
                linear-gradient(0deg, #666 0px, #666 8px, transparent 8px, transparent 16px)
              `,
                backgroundPosition: '0 0, 100% 0, 0 100%, 0 0',
                backgroundRepeat: 'repeat-x, repeat-y, repeat-x, repeat-y',
                backgroundSize: '16px 2px, 2px 16px, 16px 2px, 2px 16px',
                borderRadius: '8px'
              }}
              onDrop={handleDrop}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onClick={() => fileInputRef.current?.click()}
            >
              {file ? (
                <div className="space-y-3">
                  <FileText className="h-6 w-6 mx-auto text-[#DDD]" />
                  <div className="text-sm font-light text-white font-poppins">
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
                    className="mt-3 bg-transparent border-white/20 text-white hover:bg-[#DDD]/10"
                  >
                    <X className="h-4 w-4 mr-1" />
                    Remove
                  </Button>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="text-sm text-white font-poppins ">
                    <span className="font-light font-poppins text-white">
                      click to upload
                    </span>{" "}
                    or drag and drop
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
            <div className="text-sm text-white/80 font-poppins font-light">
              Supported Format : PDF
            </div>

            {/* Title Input - Only show when file is selected */}

            {/* Error Display */}
            {error && (
              <div className="p-3 bg-red-900/20 border border-red-500/50 rounded-md">
                <div className="text-sm text-red-300">
                  {error}
                </div>
              </div>
            )}

            {/* Generate Button */}
            <div className="flex justify-center">
              <Button
                onClick={handleUpload}
                disabled={!file || !title.trim() || isUploading}
                className="w-52 bg-transparent border border-[#484848] text-white/80 hover:bg-transparent hover:text-white font-normal font-poppins rounded-full disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-200"
                onMouseEnter={(e) => {
                  e.target.style.boxShadow = "inset 0 0px 20px rgba(69, 69, 69, 0.9)"
                }}
                onMouseLeave={(e) => {
                  e.target.style.boxShadow = "none"
                }}
              >
                Generate
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
