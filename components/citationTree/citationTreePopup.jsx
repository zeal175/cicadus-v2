"use client";

import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import CitationTree from "./citationTree"; 
import { cn } from "@/lib/utils";

export default function CitationTreePopup({
    citationTree,
    onClose,
    showOptimalPath = false,
    expandAll = false,
    onSelectPaper = () => {},
  }) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-end">
        {/* Overlay */}
        <div className="absolute inset-0 bg-black opacity-50" onClick={onClose}></div>
        {/* Side Panel */}
        <div className="relative bg-gray-900 text-white w-96 h-full overflow-y-auto shadow-lg">
          <div className="p-4 flex justify-between items-center border-b border-gray-700">
            <h2 className="text-lg font-semibold">Citation Tree</h2>
            <Button onClick={onClose} variant="ghost" className="text-gray-400 hover:text-white">
              <X className="h-6 w-6" />
            </Button>
          </div>
          <div className="p-4">
            {citationTree ? (
              <CitationTree
                data={citationTree}
                defaultShowOptimalPath={showOptimalPath}
                defaultExpandAll={expandAll}
                onSelectPaper={onSelectPaper}
              />
            ) : (
              <p>No citation data available.</p>
            )}
          </div>
        </div>
      </div>
    );
  }