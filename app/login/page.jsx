'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/contexts/AuthContext'
import Link from 'next/link'
import { cn } from '@/lib/utils'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { supabase } from '@/lib/supabase'

export default function LoginPage() {
  // --- Copying the functionalities (auth logic & state) ---
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(false)

  const router = useRouter()
  const { signIn } = useAuth()

  const handleSubmit = async (e) => {
    e.preventDefault()
    try {
      setError(null)
      setLoading(true)
      const { error } = await signIn({ email, password })
      if (error) throw error
      router.push('/')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  const handleGoogleLogin = async () => {
    await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: 'http://localhost:3000/auth/callback', // ⬅ must be set manually
      },
    })
  }
  


  // --- New layout with side-by-side Card ---
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#191919]">
      <Card className="overflow-hidden w-full max-w-4xl bg-[#7AB627]">
        <CardContent className="grid p-0 md:grid-cols-2">
          <form className="p-6 md:p-8" onSubmit={handleSubmit}>
            <div className="flex flex-col gap-6">
              {/* Title & Subtitle */}
              <div className="flex flex-col items-center text-center">
                <h1 className="text-2xl font-bold text-white">Welcome back</h1>
                <p className="text-muted-foreground text-black">
                  Login to your Cicadus account
                </p>
              </div>

              {/* Error Message */}
              {error && (
                <div className="bg-red-500 text-white p-2 rounded">
                  {error}
                </div>
              )}

              {/* Email Field */}
              <div className="grid gap-2 text-white">
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  type="email"
                  placeholder="m@example.com"
                  required
                  value={email}
                  className='text-black'
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>

              {/* Password Field */}
              <div className="grid gap-2 text-white">
                <div className="flex items-center">
                  <Label htmlFor="password">Password</Label>
                  <Link
                    href="#"
                    className="ml-auto underline-offset-2 hover:underline text-sm"
                  >
                    Forgot your password?
                  </Link>
                </div>
                <Input
                  id="password"
                  type="password"
                  required
                  value={password}
                  className='text-black'
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>

              {/* Submit Button */}
              <Button
                type="submit"
                className="w-full"
                disabled={loading}
              >
                {loading ? 'Signing in...' : 'Log in'}
              </Button>

              {/* Divider & Social Buttons (Optional) */}
              <div className="relative text-center after:absolute after:inset-0 after:top-1/2 after:z-0 after:flex after:items-center after:border-t after:border-border">
                <span className="relative z-10 bg-[#7AB627] px-2 text-black">
                  Or continue with
                </span>
              </div>
              <div className="grid grid-cols-3 gap-4">
                <Button variant="outline" className="w-full">Apple</Button>
                <Button variant="outline" className="w-full" onClick={handleGoogleLogin}>
                  Google
                </Button>
                <Button variant="outline" className="w-full">Meta</Button>
              </div>

              {/* Sign Up Link */}
              <div className="text-center">
                Don&apos;t have an account?{' '}
                <Link href="/signup" className="underline underline-offset-4">
                  Sign up
                </Link>
              </div>
            </div>
          </form>

          {/* Image Column */}
          <div className="relative hidden md:block">
            <img
              src="/placeholder.svg"
              alt="Placeholder"
              className="absolute inset-0 h-full w-full object-cover"
            />
          </div>
        </CardContent>
      </Card>

      {/* Footer or Terms */}
    </div>
  )
}
