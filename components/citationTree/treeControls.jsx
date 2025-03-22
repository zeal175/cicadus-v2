"use client"

import { Filter, Route, ArrowUpDown, LayoutTemplate, LayoutGrid } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { cn } from "@/lib/utils"

export default function SettingsMenu({
  showOptimalPath,
  setShowOptimalPath,
  layoutMode,
  setLayoutMode,
  expandAll,
  setExpandAll,
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="icon"
          className="h-8 w-8 rounded-full bg-gray-800 hover:bg-gray-700 border-gray-700"
        >
          <Filter className="h-4 w-4" />
          <span className="sr-only">Settings</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-56 bg-gray-900 border-gray-800">
        <div className="px-3 py-2 text-xs font-medium text-gray-400">Display Options</div>
        <DropdownMenuSeparator className="bg-gray-800" />
        <DropdownMenuItem className="flex items-center justify-between focus:bg-gray-800 focus:text-white">
          <div className="flex items-center gap-2">
            <Route className="h-4 w-4" />
            <span>Show Optimal Path</span>
          </div>
          <Switch
            checked={showOptimalPath}
            onCheckedChange={setShowOptimalPath}
            className="data-[state=checked]:bg-emerald-600"
          />
        </DropdownMenuItem>
        <DropdownMenuItem className="flex items-center justify-between focus:bg-gray-800 focus:text-white">
          <div className="flex items-center gap-2">
            <ArrowUpDown className="h-4 w-4" />
            <span>Expand All Nodes</span>
          </div>
          <Switch checked={expandAll} onCheckedChange={setExpandAll} className="data-[state=checked]:bg-emerald-600" />
        </DropdownMenuItem>
        <DropdownMenuSeparator className="bg-gray-800" />
        <div className="px-3 py-2 text-xs font-medium text-gray-400">Layout</div>
        <DropdownMenuSeparator className="bg-gray-800" />
        <DropdownMenuItem
          className={cn(
            "flex items-center gap-2 focus:bg-gray-800 focus:text-white",
            layoutMode === "horizontal" && "bg-gray-800 text-white",
          )}
          onClick={() => setLayoutMode("horizontal")}
        >
          <LayoutTemplate className="h-4 w-4" />
          <span>Horizontal Tree</span>
        </DropdownMenuItem>
        <DropdownMenuItem
          className={cn(
            "flex items-center gap-2 focus:bg-gray-800 focus:text-white",
            layoutMode === "vertical" && "bg-gray-800 text-white",
          )}
          onClick={() => setLayoutMode("vertical")}
        >
          <LayoutGrid className="h-4 w-4" />
          <span>Vertical Hierarchy</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

