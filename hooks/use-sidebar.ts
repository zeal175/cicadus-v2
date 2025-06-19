"use client";

import { useEffect, useState } from "react";

type SidebarState = "expanded" | "collapsed";

export interface UseSidebarReturn {
  isMobile: boolean;
  state: SidebarState;
  setState: (state: SidebarState) => void;
}

export function useSidebar(): UseSidebarReturn {
  const [isMobile, setIsMobile] = useState(false);
  const [state, setState] = useState<SidebarState>("expanded");

  useEffect(() => {
    const checkMobile = () => {
      setIsMobile(window.innerWidth < 768);
    };

    checkMobile();
    window.addEventListener("resize", checkMobile);
    return () => window.removeEventListener("resize", checkMobile);
  }, []);

  return {
    isMobile,
    state,
    setState,
  };
} 