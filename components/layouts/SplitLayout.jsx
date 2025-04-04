"use client";

import { useState, useEffect } from "react"
import { PanelGroup, Panel } from "react-resizable-panels"
import ResizeHandle from "../ui/resizeHandle"
import { cn } from "@/lib/utils"
import CitationGraphView from "../citationGraph/citationGraphView"

export default function SplitLayout({
  citationTreeData,
  children,
  maxWidth = "1800px",
  minChatWidth = "65%",
  defaultChatWidth = "65%",
  showCitationTreeInitially = true,
}) {
  const [showCitationTree, setShowCitationTree] = useState(showCitationTreeInitially)

  useEffect(() => {
    setShowCitationTree(Boolean(citationTreeData))
  }, [citationTreeData])

  return (
    <div
      className={cn(
        "mx-auto w-full relative",
        showCitationTree ? "max-w-full" : `max-w-[${maxWidth}]`
      )}
    >
      <PanelGroup
        direction="horizontal"
        units="percentages"
      >
        <Panel
          id="chat-panel"
          minSize={20}
          defaultSize={65}
          className={cn(
            showCitationTree ? "border-r border-gray-800" : "",
            "overflow-auto bg-[#1E1E1E]"
          )}
        >
          {children}
        </Panel>

        {showCitationTree && (
          <>
            <ResizeHandle />
            <Panel
              id="citation-panel"
              minSize={20}
              defaultSize={35}
              className="h-full overflow-hidden"
            >
              <div className="bg-black w-full h-full overflow-hidden">
                <CitationGraphView 
                  citationId={citationTreeData?.id} 
                  citationData={citationTreeData}
                />
              </div>
            </Panel>
          </>
        )}
      </PanelGroup>
    </div>
  )
}