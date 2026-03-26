"use client"

import { useState, useEffect } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useAuth } from "@/contexts/AuthContext"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Checkbox } from "@/components/ui/checkbox"
import Image from "next/image"

export default function SignupPage() {
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [fullName, setFullName] = useState("")
  const [agreeToTerms, setAgreeToTerms] = useState(false)
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(false)
  const { signUp, signInWithGoogle } = useAuth()
  const router = useRouter()

  useEffect(() => {
    // Check for error in URL parameters
    const urlParams = new URLSearchParams(window.location.search)
    const urlError = urlParams.get("error")
    if (urlError) {
      setError(decodeURIComponent(urlError))
      // Clean up URL without triggering a page reload
      const cleanUrl = window.location.pathname
      window.history.replaceState({}, document.title, cleanUrl)
    }
  }, [])

  // Supabase email/password signup
  const handleSubmit = async (e) => {
    e.preventDefault()

    // Validation
    if (password !== confirmPassword) {
      setError("Passwords do not match")
      return
    }

    if (password.length < 6) {
      setError("Password must be at least 6 characters long")
      return
    }

    if (!agreeToTerms) {
      setError("Please agree to the terms and conditions")
      return
    }

    try {
      setError(null)
      setLoading(true)
      const { error } = await signUp({
        email,
        password,
        options: {
          data: {
            full_name: fullName,
          },
        },
      })
      if (error) throw error

      // Show success message and redirect to login
      setError("Account created successfully! Please check your email to verify your account.")
      setTimeout(() => {
        router.push("/login")
      }, 2000)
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

      const { error } = await signInWithGoogle()

      if (error) {
        setError(error.message || "Google login failed.")
        setLoading(false)
        return
      }

      // If successful, the user will be redirected to Google
      // The loading state will be maintained until redirect
    } catch (err) {
      setError(err.message || "Google login failed.")
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-[#0a0a0a] px-4 py-8">
      <div className="w-full max-w-[340px] mx-auto">
        <div className="flex justify-center mb-10">
          <Image
            src="/cicadus-logo-dark.png"
            alt="Cicadus"
            width={48}
            height={48}
            className="object-contain opacity-90"
          />
        </div>

        <h1 className="text-2xl font-medium text-white text-center mb-8">
          Create your{" "}
          <span
            style={{
              background: "linear-gradient(135deg, #F0FFCE 0%, #B7FF77 50%, #67FFAA 100%)",
              WebkitBackgroundClip: "text",
              WebkitTextFillColor: "transparent",
              backgroundClip: "text",
            }}
          >
            Cicadus
          </span>{" "}
          account
        </h1>

        {error && (
          <p
            className={`text-sm rounded-lg px-3 py-2 mb-6 border ${
              error.includes("successfully")
                ? "text-green-300 bg-green-500/10 border-green-500/20"
                : "text-red-400/90 bg-red-500/10 border-red-500/20"
            }`}
          >
            {error}
          </p>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <Input
            id="fullName"
            type="text"
            placeholder="Full name"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="h-11 bg-[#141414] border-[#2a2a2a] text-white placeholder:text-white/40 focus:border-[#B7FF77]/50 focus:ring-1 focus:ring-[#B7FF77]/20 rounded-lg"
            required
          />
          <Input
            id="email"
            type="email"
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="h-11 bg-[#141414] border-[#2a2a2a] text-white placeholder:text-white/40 focus:border-[#B7FF77]/50 focus:ring-1 focus:ring-[#B7FF77]/20 rounded-lg"
            required
          />
          <Input
            id="password"
            type="password"
            placeholder="Password (min. 6 characters)"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="h-11 bg-[#141414] border-[#2a2a2a] text-white placeholder:text-white/40 focus:border-[#B7FF77]/50 focus:ring-1 focus:ring-[#B7FF77]/20 rounded-lg"
            required
          />
          <Input
            id="confirmPassword"
            type="password"
            placeholder="Confirm password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            className="h-11 bg-[#141414] border-[#2a2a2a] text-white placeholder:text-white/40 focus:border-[#B7FF77]/50 focus:ring-1 focus:ring-[#B7FF77]/20 rounded-lg"
            required
          />

          <label htmlFor="agreeToTerms" className="flex items-start gap-2 cursor-pointer">
            <Checkbox
              id="agreeToTerms"
              checked={agreeToTerms}
              onCheckedChange={setAgreeToTerms}
              className="mt-0.5 border-white/20 data-[state=checked]:bg-[#B7FF77] data-[state=checked]:border-[#B7FF77] rounded"
            />
            <span className="text-xs text-white/50 leading-5">
              I agree to the{" "}
              <Link href="/terms" className="text-[#B7FF77] hover:text-[#B7FF77]/80 transition-colors">
                Terms of Service
              </Link>{" "}
              and{" "}
              <Link href="/privacy" className="text-[#B7FF77] hover:text-[#B7FF77]/80 transition-colors">
                Privacy Policy
              </Link>
            </span>
          </label>

          <Button
            type="submit"
            disabled={loading}
            className="w-full h-11 bg-[#B7FF77] text-black font-medium hover:bg-[#B7FF77]/90 rounded-lg transition-colors disabled:opacity-50"
          >
            {loading ? (
              <span className="flex items-center gap-2">
                <span className="w-4 h-4 border-2 border-black/20 border-t-black rounded-full animate-spin" />
                Creating account...
              </span>
            ) : (
              "Create account"
            )}
          </Button>
        </form>

        <div className="relative my-6">
          <div className="absolute inset-0 flex items-center">
            <div className="w-full border-t border-white/10" />
          </div>
          <div className="relative flex justify-center">
            <span className="bg-[#0a0a0a] px-3 text-xs text-white/40">or</span>
          </div>
        </div>

        <Button
          type="button"
          variant="outline"
          disabled={loading}
          onClick={handleGoogleLogin}
          className="w-full h-11 bg-transparent border-white/15 text-white/90 hover:bg-white/5 hover:border-white/25 rounded-lg transition-colors disabled:opacity-50"
        >
          {loading ? (
            <span className="flex items-center gap-2">
              <span className="w-4 h-4 border-2 border-white/20 border-t-white rounded-full animate-spin" />
              Redirecting...
            </span>
          ) : (
            <span className="flex items-center gap-2">
              <svg className="w-4 h-4" viewBox="0 0 24 24">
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
              </svg>
              Continue with Google
            </span>
          )}
        </Button>

        <p className="text-center text-xs text-white/40 mt-8">
          Already have an account?{" "}
          <Link
            href="/login"
            className="text-[#B7FF77] hover:text-[#B7FF77]/80 transition-colors"
          >
            Sign in
          </Link>
        </p>
      </div>
    </div>
  )
}
