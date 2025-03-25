"use client"

import { useState, useEffect } from "react"
import {
  ChevronDown,
  ChevronRight,
  FileText,
  HelpCircle,
  Search,
  LayoutGrid,
  LayoutTemplate,
  Route,
  Download,
  Share2,
  Filter,
  X,
  ArrowUpDown,
} from "lucide-react"
import { Button } from "@/components/ui/button"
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

export default function CitationTree({
  citationId,
  defaultShowOptimalPath = true,
  defaultExpandAll = false,
}) {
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
        const res = await fetch(`/api/citationTree/${encodedId}`)

        if (!res.ok) {
          const errorText = await res.text()
          console.error("API error response:", errorText)
          throw new Error(`Failed to fetch citation tree: ${res.status}`)
        }

        const result = await res.json()
        setData(result.tree)
      } catch (err) {
        console.error("Error fetching citation tree:", err)
      } finally {
        setLoading(false)
      }
    }

    if (citationId) fetchTree()
  }, [citationId])

  if (loading) return <div className="text-white p-4">Loading Citation...</div>
  if (!data) return <div className="text-white p-4">No citation data available.</div>

  return (
    <div className="min-h-screen bg-[#1E1E1E] text-gray-100 py-6 px-4">
      <Card className="max-w-7xl mx-auto bg-[#1E1E1E] border border-emerald-600/50 shadow-xl">
        <CardHeader className="border-b border-gray-800">
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
            <div>
              <CardTitle className="text-2xl text-white flex items-center gap-2">
                Citation Tree Visualization
                <Badge variant="outline" className="ml-2 bg-gray-800 text-emerald-400 border-emerald-800">
                  Beta
                </Badge>
              </CardTitle>
              <CardDescription className="text-gray-400">
                Explore the relationships between academic papers and their citations
              </CardDescription>
            </div>
            <SettingsMenu
              showOptimalPath={showOptimalPath}
              setShowOptimalPath={setShowOptimalPath}
              layoutMode={layoutMode}
              setLayoutMode={setLayoutMode}
              expandAll={expandAll}
              setExpandAll={setExpandAll}
            />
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

        <div className="grid md:grid-cols-[1fr_320px]">
          <CardContent className="pt-6 pb-2 px-4">
            <div
              className={cn(
                "overflow-auto rounded-md bg-[#1E1E1E]/90 transition-all duration-300",
                layoutMode === "horizontal" ? "max-h-[65vh]" : "max-h-[75vh]"
              )}
              style={{
                transform: `scale(${zoomLevel / 100})`,
                transformOrigin: "top left",
              }}
            >
              <div className={cn("p-4 min-w-max", layoutMode === "vertical" && "pt-8 flex justify-center")}>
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

          <div className="border-l border-gray-800">
            <PaperDetails paper={selectedPaper} />
          </div>
        </div>

        <CardFooter className="border-t border-gray-800 flex flex-wrap gap-6 py-4">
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
          <div className="text-xs text-gray-500 ml-auto">Click on a paper to view details</div>
        </CardFooter>
      </Card>
    </div>
  )
}
