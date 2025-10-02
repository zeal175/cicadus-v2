'use client';

import { useState, useEffect } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { AlertCircle, Mail, ExternalLink } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import Link from 'next/link';

export default function DomainVerificationGate({ children, fallback = null }) {
  const { user } = useAuth();
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (user) {
      fetchProfile();
    } else {
      setLoading(false);
    }
  }, [user]);

  const fetchProfile = async () => {
    try {
      const response = await fetch(`/api/profile?userId=${user.id}`);
      const data = await response.json();
      if (response.ok) {
        setProfile(data.profile);
      }
    } catch (error) {
      console.error('Error fetching profile:', error);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  if (!user) {
    return fallback || (
      <div className="flex items-center justify-center min-h-screen">
        <Card className="max-w-md">
          <CardHeader>
            <CardTitle>Authentication Required</CardTitle>
            <CardDescription>
              Please sign in to access this feature
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Link href="/login">
              <Button className="w-full">Sign In</Button>
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <Card className="max-w-md">
          <CardHeader>
            <CardTitle>Profile Setup Required</CardTitle>
            <CardDescription>
              Please complete your profile setup first
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Link href="/onboarding">
              <Button className="w-full">Complete Setup</Button>
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!profile.is_domain_verified) {
    return (
      <div className="flex items-center justify-center min-h-screen p-6">
        <Card className="max-w-lg">
          <CardHeader>
            <div className="flex items-center gap-2 mb-2">
              <AlertCircle className="w-6 h-6 text-amber-600" />
              <CardTitle>UBC Verification Required</CardTitle>
            </div>
            <CardDescription>
              This feature is only available to verified UBC students and faculty
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <p className="text-sm text-muted-foreground">
                To access research opportunities and lab matching, you need to:
              </p>
              <ul className="text-sm text-muted-foreground space-y-1 ml-4">
                <li>• Use a UBC email address (@ubc.ca)</li>
                <li>• Complete your profile setup</li>
                <li>• Verify your domain automatically</li>
              </ul>
            </div>

            <div className="p-4 bg-blue-50 rounded-lg">
              <div className="flex items-start gap-3">
                <Mail className="w-5 h-5 text-blue-600 mt-0.5" />
                <div>
                  <p className="text-sm font-medium text-blue-900">
                    Current Email: {user.email}
                  </p>
                  <p className="text-xs text-blue-700 mt-1">
                    {user.email.endsWith('@ubc.ca') 
                      ? 'Your email looks correct. Please refresh the page.' 
                      : 'Please use a UBC email address to access this feature.'
                    }
                  </p>
                </div>
              </div>
            </div>

            <div className="flex gap-2">
              <Button 
                onClick={() => window.location.reload()} 
                variant="outline"
                className="flex-1"
              >
                Refresh Page
              </Button>
              <Button asChild className="flex-1">
                <Link href="/profile">
                  Update Profile
                </Link>
              </Button>
            </div>

            <div className="text-center">
              <p className="text-xs text-muted-foreground">
                Need help? Contact{' '}
                <a 
                  href="mailto:support@ubcresearchmatch.ca" 
                  className="text-blue-600 hover:underline inline-flex items-center gap-1"
                >
                  support@ubcresearchmatch.ca
                  <ExternalLink className="w-3 h-3" />
                </a>
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return children;
}

