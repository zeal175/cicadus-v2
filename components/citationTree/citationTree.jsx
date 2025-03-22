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
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Switch } from "@/components/ui/switch"
import { Input } from "@/components/ui/input"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Badge } from "@/components/ui/badge"

//import { sampleCitationData } from "./data/sample-data"
import TreeNodeHorizontal from "./treeNodeHorizontal"
import TreeNodeVertical from "./treeNodeVertical"
import PaperDetails from "./paperDetails"
import LayoutToggle from "./layoutToggle"
import SettingsMenu from "./settingsMenu"
import ZoomControls from "./zoomControls"
import OptimalPathToggle from "./optimalPath"

export default function CitationTree({
  data, // tree data passed from backend
  defaultShowOptimalPath = true,
  defaultExpandAll = false,
}) {
  const [showOptimalPath, setShowOptimalPath] = useState(defaultShowOptimalPath);
  const [layoutMode, setLayoutMode] = useState("vertical"); // Default to vertical
  const [zoomLevel, setZoomLevel] = useState(100);
  const [selectedPaper, setSelectedPaper] = useState(null);
  const [expandAll, setExpandAll] = useState(defaultExpandAll);

  return (
    <div className="dark min-h-screen bg-[#1E1E1E] text-gray-100 py-6 px-4">
      <Card className="max-w-7xl mx-auto bg-gray-900/60 border-gray-800 shadow-xl">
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
            <div className="flex items-center gap-2">
              <SettingsMenu
                showOptimalPath={showOptimalPath}
                setShowOptimalPath={setShowOptimalPath}
                layoutMode={layoutMode}
                setLayoutMode={setLayoutMode}
                expandAll={expandAll}
                setExpandAll={setExpandAll}
              />
            </div>
          </div>
        </CardHeader>

        <div className="border-b border-gray-800 px-6 py-2">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <OptimalPathToggle showOptimalPath={showOptimalPath} setShowOptimalPath={setShowOptimalPath} />
              <LayoutToggle layoutMode={layoutMode} setLayoutMode={setLayoutMode} />
            </div>
            <ZoomControls zoomLevel={zoomLevel} setZoomLevel={setZoomLevel} />
          </div>
        </div>

        <div className="grid md:grid-cols-[1fr_300px]">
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
  );
}