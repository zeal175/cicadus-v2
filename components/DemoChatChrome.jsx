"use client";

import { useState, useCallback } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import {
  Menu,
  FilePenLine,
  DiamondPlus,
  MessageSquare,
  Lock,
  LogIn,
  ArrowUp,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger, TooltipProvider } from "@/components/ui/tooltip";
import { AutoResizeTextarea } from "@/components/autoresize-textarea";
import { CITATION_TREE_HIDDEN } from "@/lib/featureFlags";
import { Upload, Plus } from "lucide-react";
import { LogosBetaTag } from "@/components/logos/LogosMark";

/**
 * Read-only marketing shell matching ChatForm layout: sidebar, top bar, fixed composer.
 * Actions route visitors to sign-in instead of mutating state.
 */
export default function DemoChatChrome({
  conversationTitle = "Demo",
  children,
  onSignIn,
  showComposerQuotaBar = false,
}) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(true);

  const goSignIn = useCallback(() => {
    onSignIn?.();
  }, [onSignIn]);

  return (
    <TooltipProvider>
      <div className="min-h-0 flex h-screen flex-col font-poppins sm:flex-row relative bg-[#1B1B1B] overflow-hidden">
        {/* Sidebar — aligned with chat-form.jsx */}
        <div
          className={`fixed left-0 top-0 z-30 h-screen bg-[#121212] border-r border-transparent transition-all duration-300 ease-in-out ${
            sidebarCollapsed ? "w-20" : "w-[85vw] sm:w-[320px] md:w-[256px]"
          } ${
            sidebarCollapsed ? "-translate-x-full md:translate-x-0" : "translate-x-0"
          }`}
        >
          {!sidebarCollapsed && (
            <div
              className="fixed inset-0 bg-black/50 z-20 md:hidden transition-opacity duration-100"
              onClick={() => setSidebarCollapsed(true)}
            />
          )}

          <div className="relative z-30 flex h-full min-h-0 flex-col overflow-hidden bg-[#121212] p-3 p-4 lg:p-3">
            <div className="flex items-center mb-6 lg:mb-6 mb-8">
              <button
                type="button"
                onClick={() => setSidebarCollapsed((prev) => !prev)}
                className="p-3 hover:bg-[#3A3A3A] rounded-full transition-colors"
              >
                <Menu className="h-4 w-4 lg:h-5 lg:w-5 h-5 w-5 text-gray-300" />
              </button>
            </div>

            <div className="space-y-1.5 lg:space-y-1.5 space-y-2 mb-6 lg:mb-6 mb-8">
              <button
                type="button"
                onClick={goSignIn}
                className="flex items-center gap-3 w-full px-3 py-2 text-sm text-gray-300 hover:bg-[#1B1B1B] rounded-md"
              >
                <FilePenLine className="h-4 w-4 lg:h-5 lg:w-5 h-5 w-5 mr-1 flex-shrink-0" />
                <span
                  className={`whitespace-nowrap overflow-hidden transition-all duration-150 ease-out ${
                    sidebarCollapsed ? "max-w-0 opacity-0" : "max-w-full opacity-100"
                  }`}
                >
                  New chat
                </span>
              </button>
              <button
                type="button"
                onClick={goSignIn}
                className="flex items-center gap-3 w-full px-3 py-2 text-sm text-gray-300 hover:bg-[#1B1B1B] rounded-md"
              >
                <DiamondPlus className="h-4 w-4 lg:h-5 lg:w-5 h-5 w-5 mr-1 flex-shrink-0" />
                <span
                  className={`inline-flex min-w-0 items-center gap-1.5 whitespace-nowrap overflow-hidden transition-all duration-150 ease-out ${
                    sidebarCollapsed ? "max-w-0 opacity-0" : "max-w-full opacity-100"
                  }`}
                >
                  Cicadus Logos
                  <LogosBetaTag />
                </span>
              </button>
            </div>

            <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
              {!sidebarCollapsed && (
                <>
                  <h2 className="text-[#84CC16]/90 text-[13px] lg:text-[13px] xl:text-[14px] font-poppins font-medium px-2.5 mb-3 lg:mb-3 xl:mb-4 flex-shrink-0 transition-all duration-150 ease-out">
                    Recent
                  </h2>
                  <div className="flex-1 overflow-y-auto min-h-0 pr-1 custom-scrollbar">
                    <div className="w-full text-left rounded-md px-2.5 py-2 text-[13px] bg-[#B7FF77]/15 text-[#B7FF77] border border-[#B7FF77]/25">
                      <div className="flex items-center gap-2 min-w-0">
                        <MessageSquare className="h-3.5 w-3.5 shrink-0 opacity-80" />
                        <span className="truncate font-medium">{conversationTitle}</span>
                      </div>
                      <p className="mt-1 text-[11px] text-white/45 pl-5">Public demo · read-only</p>
                    </div>
                  </div>
                </>
              )}
            </div>

            <div className="mt-auto border-t border-white/10 pt-3">
              <button
                type="button"
                onClick={goSignIn}
                className={cn(
                  "flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-[13px] text-[#ececec] hover:bg-white/[0.06]",
                  sidebarCollapsed && "justify-center px-0"
                )}
              >
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-white/10 text-[#B7FF77]">
                  <LogIn className="h-4 w-4" />
                </span>
                {!sidebarCollapsed && (
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium text-white/95">Sign in</p>
                    <p className="mt-0.5 text-[10px] text-white/45">Run your own queries</p>
                  </div>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Main column */}
        <div
          className={`flex-1 min-h-0 flex flex-col transition-all duration-500 ease-out bg-[#1B1B1B] ml-0 md:ml-20 md:transition-all md:duration-200 md:ease-out ${
            !sidebarCollapsed ? "md:ml-[256px]" : ""
          }`}
        >
          <div className="h-16 lg:h-14 border-b border-transparent flex items-center justify-between px-6 lg:px-4 sticky top-0 z-10 bg-[#1B1B1B]">
            <div className="flex items-center gap-4 lg:gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
                className="p-2 hover:bg-white/5 rounded-lg md:hidden transition-colors"
              >
                <Menu className="h-5 w-5 text-white/50" />
              </button>
              <div className="text-[15px] lg:text-[13px] font-medium tracking-tight text-white/90 truncate">
                {conversationTitle}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="hidden sm:inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/5 px-2 py-1 text-[11px] text-white/50">
                <Lock className="h-3 w-3" />
                Read-only
              </span>
              <Button
                type="button"
                size="sm"
                onClick={goSignIn}
                className="bg-[#B7FF77] text-black hover:bg-[#9BE62A] h-8 text-xs"
              >
                Sign in
              </Button>
            </div>
          </div>

          {children}

          {/* Composer — matches chat-form fixed bottom bar */}
          <div
            className={`fixed bottom-0 left-0 right-0 py-6 lg:py-5 transition-all duration-300 ease-in-out backdrop-blur-xl bg-[#1B1B1B] md:left-20 ${
              !sidebarCollapsed ? "md:left-[256px]" : ""
            }`}
          >
            <div className="mx-auto max-w-[800px] min-w-0 px-8 lg:max-w-[700px] lg:px-6">
              <div
                className={cn(
                  "min-w-0 w-full",
                  showComposerQuotaBar && "overflow-hidden rounded-2xl border border-white/10 bg-[#191919] shadow-lg"
                )}
              >
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    goSignIn();
                  }}
                  className="relative flex min-w-0 flex-col transition-all duration-300 rounded-xl border border-white/10 bg-[#191919] py-4"
                >
                  <AutoResizeTextarea
                    readOnly
                    value=""
                    onChange={() => {}}
                    placeholder="Ask Cicadus"
                    className="box-border min-h-[24px] min-w-0 w-full max-w-full lg:min-h-[20px] max-h-[200px] lg:max-h-[180px] resize-none bg-transparent px-6 lg:px-4 pt-0 pb-14 lg:pb-12 focus:outline-none text-white text-normal lg:text-sm font-poppins placeholder:text-white/30 cursor-pointer"
                    rows={1}
                    style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}
                    onFocus={goSignIn}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      goSignIn();
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        goSignIn();
                      }
                    }}
                  />
                  <div className="absolute bottom-0 left-0 right-0 flex items-center justify-between px-4 lg:px-3 py-2.5 lg:py-2 bg-transparent">
                    <div className="flex min-w-0 items-center gap-0.5">
                      <button
                        type="button"
                        onClick={goSignIn}
                        className="p-2 rounded-lg transition-all duration-200 text-white/50 hover:text-lime-500 hover:bg-white/5"
                        title="Sign in to upload"
                      >
                        {!CITATION_TREE_HIDDEN ? (
                          showComposerQuotaBar ? (
                            <Plus className="h-4 w-4" strokeWidth={1.75} />
                          ) : (
                            <Upload className="h-4 w-4" />
                          )
                        ) : (
                          <Plus className="h-4 w-4" strokeWidth={1.75} />
                        )}
                      </button>
                      <div className="flex items-center gap-0.5 ml-1">
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <button
                              type="button"
                              onClick={goSignIn}
                              className="p-2 rounded-lg transition-all duration-200 text-xs font-medium text-lime-500 bg-white/5"
                            >
                              Research
                            </button>
                          </TooltipTrigger>
                          <TooltipContent className="bg-[#1B1B1B] border-[#C3FF38]/40 text-white">
                            <p className="text-xs">Sign in to search papers across academic databases</p>
                          </TooltipContent>
                        </Tooltip>
                      </div>
                    </div>
                    <button
                      type="submit"
                      className="p-2.5 rounded-xl bg-[#ea580c] text-white shadow-md hover:bg-[#c2410c] transition-all duration-200"
                      aria-label="Sign in to send"
                    >
                      <ArrowUp className="h-4 w-4" />
                    </button>
                  </div>
                </form>
              </div>
              <p className="mt-3 text-center lg:mt-2 text-[11px] font-normal leading-relaxed text-white/35">
                <Link href="/" className="underline decoration-white/30 underline-offset-2 hover:text-white/55">
                  Home
                </Link>
                {" · "}
                Cicadus is AI and can make mistakes. Please double-check responses.
              </p>
            </div>
          </div>
        </div>
      </div>
    </TooltipProvider>
  );
}
