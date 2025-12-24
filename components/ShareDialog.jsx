"use client";

import { useState, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/hooks/use-toast";
import { Copy, Check, Link2, Camera } from "lucide-react";
import { chatService } from "@/lib/chatService";

export default function ShareDialog({ open, onOpenChange, conversationId, conversationTitle }) {
  const [loading, setLoading] = useState(false);
  const [shareUrl, setShareUrl] = useState(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) {
      setShareUrl(null);
      setCopied(false);
    }
  }, [open]);

  const handleShare = async () => {
    if (!conversationId) return;

    setLoading(true);
    try {
      const result = await chatService.shareConversation(conversationId);
      setShareUrl(result.shareUrl);
      toast({
        title: "Share link created",
        description: "A snapshot of this conversation has been created",
      });
    } catch (error) {
      console.error('Error sharing conversation:', error);
      toast({
        title: "Error",
        description: error.message || "Failed to create share link",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async () => {
    if (!shareUrl) return;

    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      toast({
        title: "Copied!",
        description: "Share link copied to clipboard",
      });
    } catch (error) {
      console.error('Error copying:', error);
      toast({
        title: "Error",
        description: "Failed to copy link",
        variant: "destructive",
      });
    }
  };


  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-[#1E1E1E] border-[#DDD]/20 text-white max-w-md">
        <DialogHeader>
          <DialogTitle className="text-white">Share Conversation</DialogTitle>
          <DialogDescription className="text-white/60">
            {conversationTitle || "Share this conversation with others"}
          </DialogDescription>
        </DialogHeader>

        {shareUrl ? (
          <div className="space-y-4">
            <div className="p-4 bg-[#050505]/50 rounded-lg border border-[#DDD]/10">
              <div className="flex items-center gap-2 mb-2">
                <Link2 className="w-4 h-4 text-[#B7FF77]" />
                <span className="text-sm font-medium text-white/90">Share Link</span>
              </div>
              <div className="flex items-center gap-2">
                <Input
                  value={shareUrl}
                  readOnly
                  className="bg-[#050505] border-[#DDD]/20 text-white/80 text-sm font-mono"
                />
                <Button
                  size="sm"
                  onClick={handleCopy}
                  className="bg-[#B7FF77] text-black hover:bg-[#9BE62A]"
                >
                  {copied ? (
                    <Check className="w-4 h-4" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                </Button>
              </div>
              <p className="text-xs text-white/50 mt-2 flex items-center gap-1">
                <Camera className="w-3 h-3" />
                <span>Snapshot mode - Read-only copy</span>
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="p-4 bg-[#050505]/50 rounded-lg border border-[#DDD]/20">
              <div className="flex items-start gap-3">
                <Camera className="w-5 h-5 text-[#B7FF77] mt-0.5" />
                <div className="flex-1">
                  <h3 className="font-medium text-white mb-1">Snapshot Share</h3>
                  <p className="text-xs text-white/60 leading-relaxed">
                    Create a read-only copy of this conversation at the current moment. 
                    Recipients will see exactly what you see now, and won't see any future changes.
                  </p>
                </div>
              </div>
            </div>

            <DialogFooter>
              <Button
                variant="ghost"
                onClick={() => onOpenChange(false)}
                className="text-white/60 hover:text-white"
              >
                Cancel
              </Button>
              <Button
                onClick={handleShare}
                disabled={loading}
                className="bg-[#B7FF77] text-black hover:bg-[#9BE62A]"
              >
                {loading ? "Creating..." : "Create Share Link"}
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

