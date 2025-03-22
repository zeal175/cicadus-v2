"use client"

import { ZoomIn, ZoomOut } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Slider } from "@/components/ui/slider"

export default function ZoomControls({ zoomLevel, setZoomLevel }) {
  return (
    <div className="flex items-center gap-2">
      <Button
        variant="outline"
        size="sm"
        className="h-8 px-2 border-gray-700 bg-gray-800 hover:bg-gray-700"
        onClick={() => setZoomLevel(Math.max(50, zoomLevel - 10))}
      >
        <ZoomOut className="h-3.5 w-3.5" />
      </Button>
      <Slider
        value={[zoomLevel]}
        min={50}
        max={150}
        step={10}
        className="w-24"
        onValueChange={(value) => setZoomLevel(value[0])}
      />
      <Button
        variant="outline"
        size="sm"
        className="h-8 px-2 border-gray-700 bg-gray-800 hover:bg-gray-700"
        onClick={() => setZoomLevel(Math.min(150, zoomLevel + 10))}
      >
        <ZoomIn className="h-3.5 w-3.5" />
      </Button>
      <span className="text-xs text-gray-400">{zoomLevel}%</span>
    </div>
  )
}

