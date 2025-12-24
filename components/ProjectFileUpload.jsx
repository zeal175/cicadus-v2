"use client";

import { useState, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Upload, FileText, X, Loader2 } from "lucide-react";
import { toast } from "@/hooks/use-toast";

export default function ProjectFileUpload({ projectId, onUploadComplete, onUploadStart, onUploadEnd }) {
  const [file, setFile] = useState(null);
  const [title, setTitle] = useState("");
  const [isUploading, setIsUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef(null);

  const handleFileSelect = (selectedFile) => {
    if (selectedFile && selectedFile.type === 'application/pdf') {
      setFile(selectedFile);
      if (!title) {
        // Auto-fill title from filename
        setTitle(selectedFile.name.replace('.pdf', '').replace(/_/g, ' '));
      }
    } else {
      toast({
        title: "Invalid File",
        description: "Please select a PDF file.",
        variant: "destructive",
      });
    }
  };

  const handleDrag = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileSelect(e.dataTransfer.files[0]);
    }
  };

  const handleUpload = async () => {
    if (!file || !projectId) {
      toast({
        title: "Error",
        description: "Please select a file and ensure project is selected.",
        variant: "destructive",
      });
      return;
    }

    setIsUploading(true);
    setProgress(0);
    onUploadStart?.();

    try {
      const formData = new FormData();
      formData.append('file', file);
      if (title.trim()) {
        formData.append('title', title.trim());
      }

      setProgress(20);

      const response = await fetch(`/api/projects/${projectId}/papers/upload`, {
        method: 'POST',
        body: formData,
      });

      setProgress(60);

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ error: 'Upload failed' }));
        throw new Error(errorData.error || 'Failed to upload file');
      }

      setProgress(100);
      const result = await response.json();

      toast({
        title: "Success",
        description: result.message || "File uploaded successfully",
      });

      // Reset form
      setFile(null);
      setTitle("");
      onUploadComplete?.();
    } catch (error) {
      console.error('Error uploading file:', error);
      toast({
        title: "Upload Failed",
        description: error.message || "Failed to upload file. Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsUploading(false);
      setProgress(0);
      onUploadEnd?.();
    }
  };

  return (
    <div className="space-y-4">
      {/* File Input */}
      <div>
        <Label htmlFor="project-file" className="text-white/80 mb-2 block">
          PDF File
        </Label>
        <div
          className={`border-2 border-dashed rounded-lg p-6 text-center transition-colors ${
            dragActive
              ? "border-lime-500 bg-lime-500/10"
              : "border-white/20 hover:border-white/40"
          }`}
          onDragEnter={handleDrag}
          onDragLeave={handleDrag}
          onDragOver={handleDrag}
          onDrop={handleDrop}
        >
          <input
            ref={fileInputRef}
            type="file"
            id="project-file"
            accept=".pdf"
            onChange={(e) => {
              if (e.target.files && e.target.files[0]) {
                handleFileSelect(e.target.files[0]);
              }
            }}
            className="hidden"
          />
          
          {file ? (
            <div className="space-y-2">
              <div className="flex items-center justify-center gap-2 text-lime-400">
                <FileText className="h-5 w-5" />
                <span className="font-medium">{file.name}</span>
                <button
                  onClick={() => {
                    setFile(null);
                    setTitle("");
                    if (fileInputRef.current) {
                      fileInputRef.current.value = "";
                    }
                  }}
                  className="ml-2 text-white/50 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="text-xs text-white/50">
                {(file.size / 1024 / 1024).toFixed(2)} MB
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              <Upload className="h-8 w-8 mx-auto text-white/40" />
              <div>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="text-lime-400 hover:text-lime-300 underline text-sm"
                >
                  Click to upload
                </button>
                <span className="text-white/50 text-sm"> or drag and drop</span>
              </div>
              <p className="text-xs text-white/40">PDF files only</p>
            </div>
          )}
        </div>
      </div>

      {/* Title Input */}
      <div>
        <Label htmlFor="project-file-title" className="text-white/80 mb-2 block">
          Title (Optional)
        </Label>
        <Input
          id="project-file-title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Enter a title for this file"
          className="bg-[#0A0A0A] border-[#DDD]/20 text-white"
          disabled={isUploading}
        />
        <p className="text-xs text-white/40 mt-1">
          If not provided, the filename will be used
        </p>
      </div>

      {/* Progress Bar */}
      {isUploading && (
        <div className="space-y-2">
          <div className="w-full bg-[#0A0A0A] rounded-full h-2">
            <div
              className="bg-lime-500 h-2 rounded-full transition-all duration-300"
              style={{ width: `${progress}%` }}
            />
          </div>
          <p className="text-xs text-white/50 text-center">
            Uploading... {progress}%
          </p>
        </div>
      )}

      {/* Upload Button */}
      <div className="flex gap-2 pt-2">
        <Button
          onClick={handleUpload}
          disabled={!file || isUploading}
          className="flex-1 bg-lime-500 text-black hover:bg-lime-400"
        >
          {isUploading ? (
            <>
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              Uploading...
            </>
          ) : (
            <>
              <Upload className="h-4 w-4 mr-2" />
              Upload File
            </>
          )}
        </Button>
      </div>
    </div>
  );
}


