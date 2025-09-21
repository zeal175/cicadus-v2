"use client"

import { useState, useEffect } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from "@/components/ui/card"
import { cn } from "@/lib/utils"
import { Badge } from "@/components/ui/badge"
import TreeNodeHorizontal from "./treeNodeHorizontal"
import TreeNodeVertical from "./treeNodeVertical"
import PaperDetails from "./paperDetails"
import LayoutToggle from "./layoutToggle"
import SettingsMenu from "./settingsMenu"
import ZoomControls from "./zoomControls"
import OptimalPathToggle from "./optimalPath"
import Loader2 from "@/components/ui/loader2"

export default function CitationTree({ citationId, defaultShowOptimalPath = true, defaultExpandAll = false }) {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [showOptimalPath, setShowOptimalPath] = useState(defaultShowOptimalPath)
  const [layoutMode, setLayoutMode] = useState("vertical")
  const [zoomLevel, setZoomLevel] = useState(100)
  const [selectedPaper, setSelectedPaper] = useState(null)
  const [expandAll, setExpandAll] = useState(defaultExpandAll)

  useEffect(() => {
    async function fetchTree() {
      try {
        const encodedId = encodeURIComponent(citationId)
        const res = await fetch(`/api/citations/tree?id=${encodedId}`)
        const result = await res.json()
        console.log("Fetched tree:", result)
        setData(result.tree)
      } catch (error) {
        console.error("Error fetching citation tree:", error)
      } finally {
        setLoading(false)
      }
    }
    if (citationId) fetchTree()
  }, [citationId])

  // For debugging: log the fetched data whenever it changes
  useEffect(() => {
    console.log("Citation tree data:", data)
  }, [data])

  if (loading) return (
    <div className="flex items-center justify-center p-12">
      <Loader2 className="h-8 w-8 animate-spin text-gray-400" />
    </div>
  )
  if (!data) return <div className="text-white p-4">No citation data available.</div>

  return (
    <div className="min-h-screen bg-[#1E1E1E] text-gray-100 py-6 px-4">
      <Card className="dark text-white border-none bg-[#1E1E1E] overflow-hidden max-w-full">
        <CardHeader className="border-b border-gray-800 bg-[#1E1E1E] pb-3">
          <div className="flex justify-between items-center">
            <div className="space-y-1">
              <CardTitle className="text-xl text-white flex items-center gap-2">
                Citation Tree Visualization 
                <Badge variant="outline" className="ml-2 bg-gray-800 text-emerald-400 border-emerald-800">
                  Beta
                </Badge>
              </CardTitle>
              <CardDescription className="text-gray-400">
                Explore the relationships between academic papers and their citations
              </CardDescription>
            </div>

            <div className="flex items-center gap-4">
              <OptimalPathToggle showOptimalPath={showOptimalPath} setShowOptimalPath={setShowOptimalPath} />
              <LayoutToggle layoutMode={layoutMode} setLayoutMode={setLayoutMode} />
              <div className="flex items-center">
                <ZoomControls zoomLevel={zoomLevel} setZoomLevel={setZoomLevel} />
              </div>
            </div>
          </div>
        </CardHeader>

        <div className="border-b border-gray-800 px-6 py-3">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <OptimalPathToggle showOptimalPath={showOptimalPath} setShowOptimalPath={setShowOptimalPath} />
              <LayoutToggle layoutMode={layoutMode} setLayoutMode={setLayoutMode} />
            </div>
            <ZoomControls zoomLevel={zoomLevel} setZoomLevel={setZoomLevel} />
          </div>
        </div>

        <div className="grid grid-cols-[2fr_1fr] min-h-[500px]">
          <CardContent className="pt-6 pb-2 px-4 relative">
            <div
              className={cn(
                "overflow-auto rounded-md bg-[#181818]/90 transition-all duration-300 scrollbar-thin scrollbar-thumb-gray-700/50 scrollbar-track-transparent",
                layoutMode === "horizontal" ? "max-h-[65vh]" : "max-h-[75vh]",
              )}
              style={{
                transform: `scale(${zoomLevel / 100})`,
                transformOrigin: "top left",
                width: "100%",
                minWidth: layoutMode === "horizontal" ? "800px" : "auto",
              }}
            >
              <div 
                className={cn(
                  "p-6",
                  layoutMode === "vertical" && "pt-8 flex justify-center",
                  layoutMode === "horizontal" && "min-w-[800px] tree-container-horizontal"
                )}
                style={{
                  paddingBottom: layoutMode === "horizontal" ? "150px" : "inherit"
                }}
              >
                {layoutMode === "horizontal" ? (
                  <TreeNodeHorizontal
                    node={data}
                    level={0}
                    showOptimalPath={showOptimalPath}
                    expandAll={expandAll}
                    onSelectPaper={setSelectedPaper}
                  />
                ) : (
                  <TreeNodeVertical
                    node={data}
                    showOptimalPath={showOptimalPath}
                    expandAll={expandAll}
                    onSelectPaper={setSelectedPaper}
                  />
                )}
              </div>
            </div>
          </CardContent>

          <div className="border-l border-gray-800 overflow-y-auto max-h-[75vh] scrollbar-thin scrollbar-thumb-gray-800 scrollbar-track-transparent">
            <PaperDetails paper={selectedPaper} />
          </div>
        </div>

        <CardFooter className="border-t border-gray-800 flex flex-wrap gap-6 py-4 bg-[#1E1E1E] sticky bottom-0">
          <div className="flex flex-col gap-3">
            <div className="flex items-center gap-4 text-sm">
              <div className="flex items-center gap-2">
                <div className="w-3 h-3 rounded-full bg-emerald-500"></div>
                <span className="text-gray-300">Optimal Citation Path</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-3 h-3 rounded-full bg-gray-600"></div>
                <span className="text-gray-300">Regular Citation</span>
              </div>
            </div>
            
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-gray-400 text-xs">Relationship Types:</span>
              <Badge className="bg-blue-900/60 text-blue-300 border-blue-800 text-xs">Background</Badge>
              <Badge className="bg-purple-900/60 text-purple-300 border-purple-800 text-xs">Methodology</Badge>
              <Badge className="bg-amber-900/60 text-amber-300 border-amber-800 text-xs">Result</Badge>
              <Badge className="bg-green-900/60 text-green-300 border-green-800 text-xs">Application</Badge>
              <Badge className="bg-rose-900/60 text-rose-300 border-rose-800 text-xs">Extension</Badge>
            </div>
          </div>
          <div className="text-xs text-gray-500 ml-auto self-start">Click on a paper to view details</div>
        </CardFooter>
      </Card>
    </div>
  )
}
