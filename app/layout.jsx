import { cn } from "@/lib/utils"
import { TooltipProvider } from "@/components/ui/tooltip"
import { Inter } from "next/font/google"
import { Sidebar } from "@/components/sidebar"
import { AuthProvider } from "@/contexts/AuthContext"
import './globals.css'

const inter = Inter({ subsets: ["latin"] })

export const metadata = {
  title: "Cicadus | Semantic Research Engine",
  description: "Visualizes citation trees...",
  icons: {
    icon: "/cicadus-logo-dark.png",
    shortcut: "/cicadus-logo-dark.png",
    apple: "/cicadus-logo-dark.png",
  },
}

export default function Layout({ children }) {
  return (
    <html lang="en">
      <body className={cn("flex min-h-svh antialiased bg-[#1E1E1E]", inter.className)}>
        <AuthProvider>
          <main className="flex-1">
            <TooltipProvider delayDuration={0}>{children}</TooltipProvider>
          </main>
        </AuthProvider>
      </body>
    </html>
  )
}



import './globals.css'