"use client";

import { Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { useSidebar } from "@/hooks/use-sidebar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

export default function AssistanceInquiry({ onClick, className }) {
  const { state } = useSidebar();
  const isCollapsed = state === "collapsed";

  const button = (
    <button
      onClick={onClick}
      className={cn(
        "group flex w-full items-center justify-between rounded-md bg-[#1E1E1E] px-3 py-2 text-sm text-white/90 transition-colors hover:bg-[#2A2A2A]",
        isCollapsed && "justify-center px-2",
        className
      )}
    >
      {!isCollapsed && <span className="font-medium">Assistance Inquiry</span>}
      <div className={cn(
        "flex h-5 w-5 items-center justify-center rounded-full bg-[#2A2A2A] group-hover:bg-[#333333]",
        !isCollapsed && "ml-2"
      )}>
        <Plus className="h-3.5 w-3.5" />
      </div>
    </button>
  );

  if (isCollapsed) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>{button}</TooltipTrigger>
        <TooltipContent side="right" align="center">
          Assistance Inquiry
        </TooltipContent>
      </Tooltip>
    );
  }

  return button;
} 