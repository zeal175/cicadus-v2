"use client"

import { useState, useEffect } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useAuth } from "@/contexts/AuthContext"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Checkbox } from "@/components/ui/checkbox"
import { MailIcon, LockIcon, ArrowRightIcon } from "lucide-react"
import Image from "next/image"

export default function LoginPage() {
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [rememberMe, setRememberMe] = useState(false)
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(false)
  const { signIn, signInWithGoogle } = useAuth()
  const [animationComplete, setAnimationComplete] = useState(false)

  const router = useRouter()

  useEffect(() => {
    // Trigger animation after component mounts
    const timer = setTimeout(() => {
      setAnimationComplete(true)
    }, 300)
    
    // Check for error in URL parameters
    const urlParams = new URLSearchParams(window.location.search)
    const urlError = urlParams.get('error')
    if (urlError) {
      setError(decodeURIComponent(urlError))
      // Clean up URL without triggering a page reload
      const cleanUrl = window.location.pathname
      window.history.replaceState({}, document.title, cleanUrl)
    }
    
    return () => clearTimeout(timer)
  }, [])

  // Supabase email/password login
  const handleSubmit = async (e) => {
    e.preventDefault()
    try {
      setError(null)
      setLoading(true)
      const { error } = await signIn({ email, password, rememberMe })
      if (error) throw error
      router.push("/")
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  // Google OAuth login
  const handleGoogleLogin = async () => {
    try {
      setLoading(true)
      setError(null)
      
      console.log('🔄 Initiating Google OAuth...')
      const { data, error } = await signInWithGoogle()
      
      if (error) {
        console.error("OAuth error:", error)
        setError(error.message || "Google login failed.")
        setLoading(false)
        return
      }
      
      // If successful, the user will be redirected to Google
      // The loading state will be maintained until redirect
      console.log('✅ Google OAuth initiated successfully')
      
    } catch (err) {
      console.error("OAuth error:", err)
      setError(err.message || "Google login failed.")
      setLoading(false)
    }
  }

  return (
    <div className="flex min-h-screen items-center font-poppins justify-center bg-[#191919] overflow-hidden relative">
      {/* Enhanced background elements */}
      <div className="absolute inset-0">
        <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-[#7AB627]/5 rounded-full blur-3xl animate-pulse"></div>
        <div className="absolute bottom-1/4 right-1/4 w-80 h-80 bg-[#7AB627]/8 rounded-full blur-3xl animate-pulse delay-1000"></div>
        <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 w-64 h-64 bg-[#7AB627]/3 rounded-full blur-3xl animate-pulse delay-500"></div>
      </div>

      <Card
        className={`relative overflow-hidden w-full max-w-md bg-black/90 backdrop-blur-xl border-[#7AB627]/30 shadow-2xl transition-all duration-700 ${
          animationComplete ? "opacity-100 translate-y-0 scale-100" : "opacity-0 translate-y-8 scale-95"
        }`}
      >
        <CardContent className="p-0">
          {/* Enhanced gradient header */}
          <div className="h-3 bg-gradient-to-r from-[#7AB627]/60 via-[#7AB627] to-[#7AB627]/80 relative overflow-hidden">
            <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/10 to-transparent animate-pulse"></div>
            <div className="absolute inset-0 bg-gradient-to-r from-[#7AB627]/20 via-transparent to-[#7AB627]/20 animate-pulse delay-700"></div>
          </div>

          <form className="p-8 space-y-6" onSubmit={handleSubmit}>
            {/* Enhanced header section */}
            <div className="flex flex-col gap-3 text-center">
               <div className="mx-auto mb-4">
                 <Image 
                   src="/cicadus-logo-dark.png" 
                   alt="Cicadus Logo" 
                   width={80} 
                   height={80} 
                   className="object-contain"
                 />
               </div>
              <h1 className="text-3xl font-bold text-white tracking-tight bg-gradient-to-r from-white to-white/90 bg-clip-text">
                Welcome back
              </h1>
              <p className="text-[#7AB627]/80 text-sm font-medium">Sign in to your Cicadus account</p>
            </div>

            {/* Enhanced Error Message */}
            {error && (
              <div className="bg-gradient-to-r from-red-500/20 to-red-600/20 border border-red-500/50 text-red-200 p-4 rounded-lg text-sm animate-in slide-in-from-top-2 duration-300 shadow-lg">
                <div className="flex items-center gap-3">
                  <div className="w-2 h-2 bg-red-400 rounded-full animate-pulse"></div>
                  <span className="font-medium">{error}</span>
                </div>
              </div>
            )}

            {/* Email Input Field */}
            <div className="space-y-2">
              <Label htmlFor="email" className="text-white/90 text-sm font-semibold tracking-wide">
                Email Address
              </Label>
              <div className="relative group">
                <MailIcon className="absolute left-4 top-1/2 transform -translate-y-1/2 w-5 h-5 text-[#7AB627]/60 group-focus-within:text-[#7AB627] transition-colors duration-200" />
                <Input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Enter your email address"
                  className="pl-12 pr-4 py-3 bg-[#141414] border-[#7AB627]/30 text-white placeholder:text-white/40 focus:border-[#7AB627] focus:ring-2 focus:ring-[#7AB627]/20 transition-all duration-300 rounded-lg shadow-inner"
                  required
                />
                <div className="absolute inset-0 rounded-lg bg-gradient-to-r from-[#7AB627]/5 to-transparent opacity-0 group-focus-within:opacity-100 transition-opacity duration-300 pointer-events-none"></div>
              </div>
            </div>

            {/* Password Input Field */}
            <div className="space-y-2">
              <Label htmlFor="password" className="text-white/90 text-sm font-semibold tracking-wide">
                Password
              </Label>
              <div className="relative group">
                <LockIcon className="absolute left-4 top-1/2 transform -translate-y-1/2 w-5 h-5 text-[#7AB627]/60 group-focus-within:text-[#7AB627] transition-colors duration-200" />
                <Input
                  id="password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="pl-12 pr-4 py-3 bg-[#141414] border-[#7AB627]/30 text-white placeholder:text-white/40 focus:border-[#7AB627] focus:ring-2 focus:ring-[#7AB627]/20 transition-all duration-300 rounded-lg shadow-inner"
                  required
                />
                <div className="absolute inset-0 rounded-lg bg-gradient-to-r from-[#7AB627]/5 to-transparent opacity-0 group-focus-within:opacity-100 transition-opacity duration-300 pointer-events-none"></div>
              </div>
            </div>

            {/* Remember Me Checkbox */}
            <div className="flex items-center space-x-2">
              <Checkbox
                id="rememberMe"
                checked={rememberMe}
                onCheckedChange={setRememberMe}
                className="border-[#7AB627]/30 data-[state=checked]:bg-[#7AB627] data-[state=checked]:border-[#7AB627]"
              />
              <Label
                htmlFor="rememberMe"
                className="text-sm text-white/80 font-medium cursor-pointer select-none"
              >
                Remember me for 30 days
              </Label>
            </div>

            {/* Enhanced Login Button */}
            <Button
              type="submit"
              disabled={loading}
              className="w-full bg-gradient-to-r from-[#7AB627] to-[#7AB627]/90 hover:from-[#7AB627]/90 hover:to-[#7AB627] text-white font-semibold py-3 px-6 transition-all duration-300 transform hover:scale-[1.02] active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed disabled:transform-none shadow-lg shadow-[#7AB627]/20 hover:shadow-xl hover:shadow-[#7AB627]/30"
            >
              <div className="flex items-center justify-center gap-2">
                {loading ? (
                  <>
                    <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                    <span>Signing in...</span>
                  </>
                ) : (
                  <>
                    <span>Sign In</span>
                    <ArrowRightIcon className="w-5 h-5 transition-transform group-hover:translate-x-1" />
                  </>
                )}
              </div>
            </Button>

            {/* Enhanced Divider */}
            <div className="relative text-center py-2">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-gradient-to-r from-transparent via-[#7AB627]/30 to-transparent"></div>
              </div>
              <div className="relative flex justify-center">
                <span className="bg-black/90 px-6 py-1 text-sm text-white/60 font-medium rounded-full border border-[#7AB627]/20">
                  or continue with
                </span>
              </div>
            </div>

            {/* Enhanced Google Button */}
            <Button
              type="button"
              variant="outline"
              disabled={loading}
              className="w-full bg-gradient-to-r from-[#141414] to-[#1a1a1a] text-[#7AB627] border border-[#7AB627]/30 hover:bg-gradient-to-r hover:from-[#7AB627] hover:to-[#7AB627]/90 hover:text-white hover:border-[#7AB627] transition-all duration-300 transform hover:scale-[1.02] active:scale-[0.98] py-3 px-6 shadow-lg hover:shadow-xl hover:shadow-[#7AB627]/20 disabled:opacity-50 disabled:cursor-not-allowed disabled:transform-none"
              onClick={handleGoogleLogin}
            >
              <div className="flex items-center justify-center gap-3">
                {loading ? (
                  <>
                    <div className="w-5 h-5 border-2 border-[#7AB627]/30 border-t-[#7AB627] rounded-full animate-spin"></div>
                    <span>Redirecting to Google...</span>
                  </>
                ) : (
                  <>
                    <svg className="w-5 h-5" viewBox="0 0 24 24">
                      <path
                        fill="currentColor"
                        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                      />
                      <path
                        fill="currentColor"
                        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                      />
                      <path
                        fill="currentColor"
                        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                      />
                      <path
                        fill="currentColor"
                        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                      />
                      <path fill="none" d="M1 1h22v22H1z" />
                    </svg>
                    <span className="font-medium">Continue with Google</span>
                  </>
                )}
              </div>
            </Button>

            {/* Enhanced Sign Up Link */}
            <div className="text-center pt-6 border-t border-[#7AB627]/10">
              <p className="text-white/60 text-sm">
                {"Don't have an account? "}
                <Link
                  href="/signup"
                  className="text-[#7AB627] hover:text-[#7AB627]/80 font-semibold transition-all duration-200 hover:underline decoration-[#7AB627]/50 underline-offset-2"
                >
                  Create one now
                </Link>
              </p>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Enhanced animated circles */}
      <div className="fixed bottom-0 left-0 w-40 h-40 bg-[#7AB627]/10 rounded-full blur-3xl animate-pulse"></div>
      <div className="fixed top-20 right-10 w-72 h-72 bg-[#7AB627]/5 rounded-full blur-3xl animate-pulse delay-1000"></div>
      <div className="fixed bottom-20 right-20 w-24 h-24 bg-[#7AB627]/15 rounded-full blur-2xl animate-pulse delay-500"></div>
    </div>
  )
}
