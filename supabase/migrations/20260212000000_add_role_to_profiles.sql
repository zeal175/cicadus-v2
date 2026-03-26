-- Add role column to profiles table for admin checks
-- Default is 'user'; set role = 'admin' for admin users via:
-- UPDATE profiles SET role = 'admin' WHERE email = 'your-email@example.com';

ALTER TABLE profiles ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'user';
