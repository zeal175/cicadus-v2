import { cn } from "@/lib/utils"
import { TooltipProvider } from "@/components/ui/tooltip"
import { Inter } from "next/font/google"
import { Sidebar } from "@/components/sidebar"

const inter = Inter({ subsets: ["latin"] })

export const metadata = {
  title: "OpenAI and AI SDK Chatbot",
  description: "A simple chatbot built using the AI SDK and gpt-4o-mini.",
    generator: 'v0.dev'
}

export default function Layout({ children }) {
  return (
    <html lang="en">
      <body className={cn("flex min-h-svh antialiased bg-[#1E1E1E]", inter.className)}>
        <Sidebar className="hidden md:flex" />
        <main className="flex-1">
          <TooltipProvider delayDuration={0}>{children}</TooltipProvider>
        </main>
      </body>
    </html>
  )
}



import './globals.css'