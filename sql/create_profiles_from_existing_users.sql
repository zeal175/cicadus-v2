-- Standalone SQL: Create profiles table from existing auth.users and citation_jobs
-- Run this directly in your Supabase SQL editor or via psql

-- 1. Create profiles table with all fields (if it doesn't exist)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID REFERENCES auth.users(id) PRIMARY KEY,
  email TEXT,
  created_at TIMESTAMPTZ DEFAULT TIMEZONE('utc', NOW()) NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT TIMEZONE('utc', NOW()) NOT NULL
);

-- 2. Add columns if they don't exist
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

-- 3. Insert all users from auth.users with display name extraction
-- Extract full_name from multiple possible locations in user metadata
INSERT INTO public.profiles (id, email, full_name, avatar_url, created_at, updated_at, onboarding_completed)
SELECT 
  au.id,
  au.email,
  -- Extract display name from various possible locations
  COALESCE(
    au.raw_user_meta_data->>'full_name',
    au.raw_user_meta_data->>'name',
    au.raw_user_meta_data->>'display_name',
    au.raw_app_meta_data->>'full_name',
    au.raw_app_meta_data->>'name',
    au.raw_app_meta_data->>'display_name',
    -- Try to extract from email if nothing else works
    SPLIT_PART(au.email, '@', 1)
  ) as full_name,
  COALESCE(
    au.raw_user_meta_data->>'avatar_url',
    au.raw_user_meta_data->>'picture',
    au.raw_app_meta_data->>'avatar_url',
    au.raw_app_meta_data->>'picture'
  ) as avatar_url,
  au.created_at,
  COALESCE(au.updated_at, au.created_at) as updated_at,
  false as onboarding_completed
FROM auth.users au
ON CONFLICT (id) DO UPDATE SET
  email = COALESCE(profiles.email, EXCLUDED.email),
  full_name = COALESCE(
    NULLIF(profiles.full_name, ''),
    EXCLUDED.full_name
  ),
  avatar_url = COALESCE(
    NULLIF(profiles.avatar_url, ''),
    EXCLUDED.avatar_url
  ),
  updated_at = GREATEST(profiles.updated_at, EXCLUDED.updated_at);

-- 4. Update profiles with job statistics from citation_jobs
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

-- 5. Ensure any users from citation_jobs (not in auth.users) are also added
-- This handles edge cases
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

-- 6. Create indexes
CREATE INDEX IF NOT EXISTS idx_profiles_email ON public.profiles(email);
CREATE INDEX IF NOT EXISTS idx_profiles_onboarding_completed ON public.profiles(onboarding_completed);
CREATE INDEX IF NOT EXISTS idx_profiles_last_active_at ON public.profiles(last_active_at DESC);
CREATE INDEX IF NOT EXISTS idx_profiles_total_jobs_count ON public.profiles(total_jobs_count DESC);

-- 7. Enable RLS
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- 8. Create RLS policies
DROP POLICY IF EXISTS "Users can view their own profile" ON public.profiles;
CREATE POLICY "Users can view their own profile" ON public.profiles
  FOR SELECT USING (auth.uid() = id);

DROP POLICY IF EXISTS "Users can update their own profile" ON public.profiles;
CREATE POLICY "Users can update their own profile" ON public.profiles
  FOR UPDATE USING (auth.uid() = id);

-- 9. Verify the data - Check what was extracted
SELECT 
  id,
  email,
  full_name,
  total_jobs_count,
  onboarding_completed,
  created_at
FROM public.profiles
ORDER BY created_at DESC
LIMIT 20;

-- Summary statistics
SELECT 
  COUNT(*) as total_profiles,
  COUNT(DISTINCT id) as unique_users,
  COUNT(*) FILTER (WHERE full_name IS NOT NULL AND full_name != '') as users_with_names,
  SUM(total_jobs_count) as total_jobs_across_all_users,
  COUNT(*) FILTER (WHERE onboarding_completed = true) as users_completed_onboarding
FROM public.profiles;
SELECT 
  COUNT(*) as total_profiles,
  COUNT(DISTINCT id) as unique_users,
  SUM(total_jobs_count) as total_jobs_across_all_users,
  COUNT(*) FILTER (WHERE onboarding_completed = true) as users_completed_onboarding
FROM public.profiles;



