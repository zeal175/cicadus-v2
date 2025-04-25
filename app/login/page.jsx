"use client"

import { useState, useEffect } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useAuth } from "@/contexts/AuthContext"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { MailIcon, LockIcon, ArrowRightIcon } from "lucide-react"

export default function LoginPage() {
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(false)
  const { signInWithGoogle } = useAuth()
  const [animationComplete, setAnimationComplete] = useState(false)

  const router = useRouter()

  useEffect(() => {
    // Trigger animation after component mounts
    const timer = setTimeout(() => {
      setAnimationComplete(true)
    }, 300)
    return () => clearTimeout(timer)
  }, [])

  // Placeholder function for login logic
  const handleSubmit = async (e) => {
    e.preventDefault()
    try {
      setError(null)
      setLoading(true)
      // Replace with actual sign-in logic
      const { error } = await signIn({ email, password })
      if (error) throw error
      router.push("/")
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  // Placeholder function for Google login logic
  const handleGoogleLogin = async () => {
    try {
      await signInWithGoogle() // Your Google login function
    } catch (err) {
      console.error("OAuth error:", err)
      setError("Google login failed.")
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#191919] overflow-hidden">
      <Card
        className={`overflow-hidden w-full max-w-md bg-black/80 backdrop-blur-lg border-[#7AB627]/20 shadow-xl transition-all duration-700 ${
          animationComplete ? "opacity-100 translate-y-0" : "opacity-0 translate-y-8"
        }`}
      >
        <CardContent className="p-0">
          <div className="h-2 bg-gradient-to-r from-[#7AB627]/70 to-[#7AB627]"></div>
          <form className="p-8 space-y-6" onSubmit={handleSubmit}>
            <div className="flex flex-col gap-2 text-center">
              <h1 className="text-2xl font-bold text-white">Welcome back</h1>
              <p className="text-[#7AB627]/80 text-sm">Login to your Cicadus account</p>
            </div>

            {/* Error Message */}
            {error && (
              <div className="bg-red-500/20 border border-red-500/50 text-red-200 p-3 rounded-md text-sm animate-pulse">
                {error}
              </div>
            )}

            {/* Email Field */}
            <div className="space-y-2">
              <Label htmlFor="email" className="text-white/90 text-sm">
                Email
              </Label>
              <div className="relative">
                <div className="absolute left-3 top-1/2 -translate-y-1/2 text-[#7AB627]/70">
                  <MailIcon size={18} />
                </div>
                <Input
                  id="email"
                  type="email"
                  placeholder="m@example.com"
                  required
                  value={email}
                  className="bg-black/50 border-[#7AB627]/30 pl-10 h-12 focus:border-[#7AB627] focus:ring-[#7AB627]/20 text-white transition-all"
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
            </div>

            {/* Password Field */}
            <div className="space-y-2">
              <div className="flex items-center">
                <Label htmlFor="password" className="text-white/90 text-sm">
                  Password
                </Label>
                <Link
                  href="#"
                  className="ml-auto text-[#7AB627] hover:text-[#7AB627]/80 text-xs transition-colors"
                >
                  Forgot password?
                </Link>
              </div>
              <div className="relative">
                <div className="absolute left-3 top-1/2 -translate-y-1/2 text-[#7AB627]/70">
                  <LockIcon size={18} />
                </div>
                <Input
                  id="password"
                  type="password"
                  required
                  value={password}
                  className="bg-black/50 border-[#7AB627]/30 pl-10 h-12 focus:border-[#7AB627] focus:ring-[#7AB627]/20 text-white transition-all"
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
            </div>

            {/* Submit Button */}
            <Button
              type="submit"
              className="w-full bg-[#7AB627] hover:bg-[#7AB627]/90 text-black font-medium h-12 transition-all duration-300 group"
              disabled={loading}
            >
              {loading ? (
                <span className="flex items-center justify-center">
                  <svg
                    className="animate-spin -ml-1 mr-2 h-4 w-4 text-black"
                    xmlns="http://www.w3.org/2000/svg"
                    fill="none"
                    viewBox="0 0 24 24"
                  >
                    <circle
                      className="opacity-25"
                      cx="12"
                      cy="12"
                      r="10"
                      stroke="currentColor"
                      strokeWidth="4"
                    ></circle>
                    <path
                      className="opacity-75"
                      fill="currentColor"
                      d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                    ></path>
                  </svg>
                  Signing in...
                </span>
              ) : (
                <span className="flex items-center justify-center">
                  Log in
                  <ArrowRightIcon className="ml-2 opacity-70 group-hover:translate-x-1 transition-transform" />
                </span>
              )}
            </Button>

            {/* Divider */}
            <div className="relative text-center">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-[#7AB627]/20"></div>
              </div>
              <div className="relative flex justify-center">
                <span className="bg-black px-2 text-sm text-[#7AB627]/70">Or continue with</span>
              </div>
            </div>

            {/* Google Button */}
            <Button
              type="button"
              variant="outline"
              className="w-full border-[#7AB627]/30 text-white hover:bg-[#7AB627]/10 hover:border-[#7AB627]/50 transition-all duration-300"
              onClick={handleGoogleLogin}
            >
              <svg className="w-5 h-5 mr-2" viewBox="0 0 24 24">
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
              Continue with Google
            </Button>

            {/* Sign Up Link */}
          </form>
        </CardContent>
      </Card>

      {/* Animated circles */}
      <div className="fixed bottom-0 left-0 w-32 h-32 bg-[#7AB627]/10 rounded-full blur-3xl animate-pulse"></div>
      <div className="fixed top-20 right-10 w-64 h-64 bg-[#7AB627]/5 rounded-full blur-3xl animate-pulse"></div>
    </div>
  )
}
