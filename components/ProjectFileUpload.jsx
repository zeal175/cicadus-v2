"use client";

import { useState, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Upload, FileText, X, Loader2 } from "lucide-react";
import { toast } from "@/hooks/use-toast";

export default function ProjectFileUpload({ projectId, onUploadComplete, onUploadStart, onUploadEnd }) {
  const [files, setFiles] = useState([]);
  const [title, setTitle] = useState("");
  const [isUploading, setIsUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef(null);

  const handleFileSelect = (selectedFiles) => {
    const incoming = Array.from(selectedFiles || []);
    const pdfs = incoming.filter((selectedFile) => selectedFile?.type === 'application/pdf');
    const rejected = incoming.length - pdfs.length;

    if (rejected > 0 || pdfs.length === 0) {
      toast({
        title: "Invalid File",
        description: rejected > 0
          ? `${rejected} file${rejected === 1 ? '' : 's'} skipped. Please select PDF files only.`
          : "Please select at least one PDF file.",
        variant: "destructive",
      });
    }

    if (pdfs.length === 0) return;

    setFiles((prev) => {
      const seen = new Set(prev.map((file) => `${file.name}:${file.size}`));
      const next = [...prev];
      for (const pdfFile of pdfs) {
        const key = `${pdfFile.name}:${pdfFile.size}`;
        if (!seen.has(key)) {
          seen.add(key);
          next.push(pdfFile);
        }
      }
      return next;
    });

    if (pdfs.length === 1 && files.length === 0 && !title) {
      setTitle(pdfs[0].name.replace(/\.pdf$/i, '').replace(/_/g, ' '));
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
    
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleFileSelect(e.dataTransfer.files);
    }
  };

  const removeFile = (indexToRemove) => {
    setFiles((prev) => prev.filter((_, idx) => idx !== indexToRemove));
    if (files.length <= 1) setTitle("");
  };

  const handleUpload = async () => {
    if (files.length === 0 || !projectId) {
      toast({
        title: "Error",
        description: "Please select at least one file and ensure project is selected.",
        variant: "destructive",
      });
      return;
    }

    setIsUploading(true);
    setProgress(0);
    onUploadStart?.();

    try {
      const formData = new FormData();
      if (files.length === 1) {
        formData.append('file', files[0]);
      } else {
        files.forEach((pdfFile) => formData.append('files', pdfFile));
      }
      if (files.length === 1 && title.trim()) {
        formData.append('title', title.trim());
      }

      setProgress(20);

      const response = await fetch(`/api/projects/${projectId}/papers/upload`, {
        method: 'POST',
        body: formData,
      });

      setProgress(60);

      if (!response.ok && response.status !== 207) {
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
      setFiles([]);
      setTitle("");
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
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
            multiple
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                handleFileSelect(e.target.files);
              }
            }}
            className="hidden"
          />
          
          {files.length > 0 ? (
            <div className="space-y-2 text-left">
              <p className="text-xs text-lime-400 text-center">
                {files.length} PDF{files.length === 1 ? '' : 's'} selected
              </p>
              <div className="max-h-40 overflow-y-auto space-y-2 pr-1">
                {files.map((selectedFile, idx) => (
                  <div key={`${selectedFile.name}-${selectedFile.size}-${idx}`} className="flex items-center gap-2 rounded-md bg-black/20 px-2 py-1.5">
                    <FileText className="h-4 w-4 text-lime-400 flex-shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm text-white truncate">{selectedFile.name}</p>
                      <p className="text-xs text-white/50">
                        {(selectedFile.size / 1024 / 1024).toFixed(2)} MB
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeFile(idx)}
                      className="text-white/50 hover:text-white"
                      disabled={isUploading}
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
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
          placeholder={files.length > 1 ? "Titles will be extracted per file" : "Enter a title for this file"}
          className="bg-[#0A0A0A] border-[#DDD]/20 text-white"
          disabled={isUploading || files.length > 1}
        />
        <p className="text-xs text-white/40 mt-1">
          {files.length > 1 ? "For multiple files, titles are extracted from each PDF." : "If not provided, the filename will be used"}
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
          disabled={files.length === 0 || isUploading}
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
              Upload {files.length > 1 ? `${files.length} Files` : 'File'}
            </>
          )}
        </Button>
      </div>
    </div>
  );
}


