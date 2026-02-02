-- Migration: Add onboarding_completed column to profiles
-- Date: 2025-01-02
-- Description: Tracks whether user has completed onboarding

-- Add onboarding_completed column to profiles table
ALTER TABLE public.profiles 
ADD COLUMN IF NOT EXISTS onboarding_completed BOOLEAN DEFAULT false;

-- Create index for faster lookups
CREATE INDEX IF NOT EXISTS idx_profiles_onboarding_completed ON public.profiles(onboarding_completed);

-- Update existing users to have onboarding_completed = false (they'll see onboarding)
UPDATE public.profiles 
SET onboarding_completed = false 
WHERE onboarding_completed IS NULL;



