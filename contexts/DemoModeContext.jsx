"use client";

import { createContext, useContext } from "react";

/**
 * When true (e.g. public marketing demo), skip authenticated calls and hide actions that require a session.
 */
export const DemoModeContext = createContext({ isReadOnlyDemo: false });

export function useDemoMode() {
  const ctx = useContext(DemoModeContext);
  return { isReadOnlyDemo: ctx?.isReadOnlyDemo ?? false };
}
