"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"

/** After OAuth, Supabase redirects to `/`. Consume `cicadus_after_login` and send users to pricing etc. */
export function PostLoginRedirect() {
  const router = useRouter()
  useEffect(() => {
    try {
      const path = sessionStorage.getItem("cicadus_after_login")
      if (path && path.startsWith("/") && !path.startsWith("//")) {
        sessionStorage.removeItem("cicadus_after_login")
        router.replace(path)
      }
    } catch {
      /* ignore */
    }
  }, [router])
  return null
}
