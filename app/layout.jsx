import { Poppins } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "@/components/theme-provider";
import { TooltipProvider } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { AuthProvider } from "@/contexts/AuthContext";
import { SidebarProvider } from "@/contexts/SidebarContext";

const poppins = Poppins({ 
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
});

export const metadata = {
  title: "Cicadus",
  description: "Your research assistant",
  icons: {
    icon: [
      {
        url: '/cicadus-logo-dark.png',
        sizes: '32x32',
        type: 'image/png',
      },
      {
        url: '/favicon.png',
        sizes: '16x16',
        type: 'image/png',
      }
    ],
    apple: [
      {
        url: '/cicadus-logo-dark.png',
        sizes: '180x180',
        type: 'image/png',
      }
    ],
    shortcut: '/cicadus-logo-dark.png',
  },
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <head>
        <link rel="icon" href="/cicadus-logo-dark.png" type="image/png" />
        <link rel="shortcut icon" href="/cicadus-logo-dark.png" type="image/png" />
        <link rel="apple-touch-icon" href="/cicadus-logo-dark.png" />
      </head>
      <body className={cn("bg-background text-foreground", poppins.className)}>
        <ThemeProvider attribute="class" defaultTheme="dark" enableSystem>
          <AuthProvider>
            <SidebarProvider>
              <TooltipProvider>{children}</TooltipProvider>
            </SidebarProvider>
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}



import './globals.css'