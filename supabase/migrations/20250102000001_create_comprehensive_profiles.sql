-- Migration: Create comprehensive user profiles table
-- Date: 2025-01-02
-- Description: Creates/updates profiles table and migrates users from auth.users and citation_jobs

-- Step 1: Create comprehensive profiles table (if it doesn't exist or enhance existing)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID REFERENCES auth.users(id) PRIMARY KEY,
  email TEXT,
  full_name TEXT,
  avatar_url TEXT,
  
  -- Onboarding and preferences
  onboarding_completed BOOLEAN DEFAULT false,
  
  -- User activity metrics
  first_job_created_at TIMESTAMPTZ,
  last_active_at TIMESTAMPTZ,
  total_jobs_count INTEGER DEFAULT 0,
  
  -- Metadata
  created_at TIMESTAMPTZ DEFAULT TIMEZONE('utc', NOW()) NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT TIMEZONE('utc', NOW()) NOT NULL
);

-- Step 2: Add columns if they don't exist (for existing profiles table)
DO $$ 
BEGIN
  -- Add email column if it doesn't exist
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                 WHERE table_schema = 'public' 
                 AND table_name = 'profiles' 
                 AND column_name = 'email') THEN
    ALTER TABLE public.profiles ADD COLUMN email TEXT;
  END IF;

  -- Add full_name column if it doesn't exist
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                 WHERE table_schema = 'public' 
                 AND table_name = 'profiles' 
                 AND column_name = 'full_name') THEN
    ALTER TABLE public.profiles ADD COLUMN full_name TEXT;
  END IF;

  -- Add avatar_url column if it doesn't exist
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                 WHERE table_schema = 'public' 
                 AND table_name = 'profiles' 
                 AND column_name = 'avatar_url') THEN
    ALTER TABLE public.profiles ADD COLUMN avatar_url TEXT;
  END IF;

  -- Add onboarding_completed column if it doesn't exist
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                 WHERE table_schema = 'public' 
                 AND table_name = 'profiles' 
                 AND column_name = 'onboarding_completed') THEN
    ALTER TABLE public.profiles ADD COLUMN onboarding_completed BOOLEAN DEFAULT false;
  END IF;

  -- Add first_job_created_at column if it doesn't exist
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                 WHERE table_schema = 'public' 
                 AND table_name = 'profiles' 
                 AND column_name = 'first_job_created_at') THEN
    ALTER TABLE public.profiles ADD COLUMN first_job_created_at TIMESTAMPTZ;
  END IF;

  -- Add last_active_at column if it doesn't exist
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                 WHERE table_schema = 'public' 
                 AND table_name = 'profiles' 
                 AND column_name = 'last_active_at') THEN
    ALTER TABLE public.profiles ADD COLUMN last_active_at TIMESTAMPTZ;
  END IF;

  -- Add total_jobs_count column if it doesn't exist
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                 WHERE table_schema = 'public' 
                 AND table_name = 'profiles' 
                 AND column_name = 'total_jobs_count') THEN
    ALTER TABLE public.profiles ADD COLUMN total_jobs_count INTEGER DEFAULT 0;
  END IF;
END $$;

-- Step 3: Migrate users from auth.users
-- Insert users from auth.users who don't exist in profiles
INSERT INTO public.profiles (id, email, full_name, avatar_url, created_at, updated_at, onboarding_completed)
SELECT 
  au.id,
  au.email,
  COALESCE(au.raw_user_meta_data->>'full_name', au.raw_user_meta_data->>'name') as full_name,
  au.raw_user_meta_data->>'avatar_url' as avatar_url,
  au.created_at,
  au.updated_at,
  false as onboarding_completed
FROM auth.users au
LEFT JOIN public.profiles p ON au.id = p.id
WHERE p.id IS NULL
ON CONFLICT (id) DO NOTHING;

-- Step 4: Update existing profiles with data from auth.users
UPDATE public.profiles p
SET 
  email = COALESCE(p.email, au.email),
  full_name = COALESCE(
    p.full_name, 
    COALESCE(au.raw_user_meta_data->>'full_name', au.raw_user_meta_data->>'name')
  ),
  avatar_url = COALESCE(
    p.avatar_url, 
    au.raw_user_meta_data->>'avatar_url'
  ),
  updated_at = GREATEST(p.updated_at, au.updated_at)
FROM auth.users au
WHERE p.id = au.id;

-- Step 5: Migrate user activity data from citation_jobs
-- Update profiles with job statistics and activity dates
UPDATE public.profiles p
SET 
  total_jobs_count = COALESCE(job_stats.total_jobs, 0),
  first_job_created_at = COALESCE(p.first_job_created_at, job_stats.first_job_created_at),
  last_active_at = COALESCE(
    GREATEST(p.last_active_at, job_stats.last_job_created_at),
    job_stats.last_job_created_at
  ),
  updated_at = NOW()
FROM (
  SELECT 
    user_id,
    COUNT(*) as total_jobs,
    MIN(created_at) as first_job_created_at,
    MAX(created_at) as last_job_created_at
  FROM citation_jobs
  GROUP BY user_id
) job_stats
WHERE p.id = job_stats.user_id;

-- Step 6: Ensure all users from citation_jobs exist in profiles
-- (This handles edge cases where citation_jobs might have orphaned user_ids)
INSERT INTO public.profiles (id, email, created_at, updated_at, onboarding_completed, first_job_created_at, last_active_at, total_jobs_count)
SELECT DISTINCT
  cj.user_id,
  COALESCE(au.email, 'unknown@example.com') as email,
  COALESCE(au.created_at, MIN(cj.created_at)) as created_at,
  NOW() as updated_at,
  false as onboarding_completed,
  MIN(cj.created_at) as first_job_created_at,
  MAX(cj.created_at) as last_active_at,
  COUNT(*) as total_jobs_count
FROM citation_jobs cj
LEFT JOIN auth.users au ON cj.user_id = au.id
LEFT JOIN public.profiles p ON cj.user_id = p.id
WHERE p.id IS NULL
GROUP BY cj.user_id, au.email, au.created_at
ON CONFLICT (id) DO UPDATE SET
  total_jobs_count = EXCLUDED.total_jobs_count,
  first_job_created_at = COALESCE(profiles.first_job_created_at, EXCLUDED.first_job_created_at),
  last_active_at = GREATEST(profiles.last_active_at, EXCLUDED.last_active_at),
  updated_at = NOW();

-- Step 7: Create indexes for better performance
CREATE INDEX IF NOT EXISTS idx_profiles_email ON public.profiles(email);
CREATE INDEX IF NOT EXISTS idx_profiles_onboarding_completed ON public.profiles(onboarding_completed);
CREATE INDEX IF NOT EXISTS idx_profiles_last_active_at ON public.profiles(last_active_at DESC);
CREATE INDEX IF NOT EXISTS idx_profiles_total_jobs_count ON public.profiles(total_jobs_count DESC);

-- Step 8: Enable Row Level Security (if not already enabled)
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- Step 9: Create/Update RLS policies
DROP POLICY IF EXISTS "Users can view their own profile" ON public.profiles;
CREATE POLICY "Users can view their own profile" ON public.profiles
  FOR SELECT USING (auth.uid() = id);

DROP POLICY IF EXISTS "Users can update their own profile" ON public.profiles;
CREATE POLICY "Users can update their own profile" ON public.profiles
  FOR UPDATE USING (auth.uid() = id);

-- Step 10: Create function to update updated_at timestamp
CREATE OR REPLACE FUNCTION update_profiles_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Step 11: Create trigger for updated_at (drop if exists first)
DROP TRIGGER IF EXISTS update_profiles_updated_at ON public.profiles;
CREATE TRIGGER update_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION update_profiles_updated_at();

-- Step 12: Update trigger function to auto-create profile on user signup
CREATE OR REPLACE FUNCTION public.handle_new_profile()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (
    id, 
    email, 
    full_name, 
    avatar_url,
    onboarding_completed,
    created_at,
    updated_at
  ) VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name'),
    NEW.raw_user_meta_data->>'avatar_url',
    false,
    NEW.created_at,
    NEW.updated_at
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Step 13: Add comments for documentation
COMMENT ON TABLE public.profiles IS 'Comprehensive user profiles with activity metrics and preferences';
COMMENT ON COLUMN public.profiles.email IS 'User email from auth.users';
COMMENT ON COLUMN public.profiles.full_name IS 'User full name from metadata';
COMMENT ON COLUMN public.profiles.onboarding_completed IS 'Whether user has completed onboarding flow';
COMMENT ON COLUMN public.profiles.total_jobs_count IS 'Total number of citation jobs created by user';
COMMENT ON COLUMN public.profiles.first_job_created_at IS 'Timestamp of user''s first citation job';
COMMENT ON COLUMN public.profiles.last_active_at IS 'Last activity timestamp from jobs or profile updates';



