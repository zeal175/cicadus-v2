-- Migration: Remove notes system
-- Date: 2025-01-01
-- Description: Drops all notes-related tables and their dependencies

-- Drop tables in reverse order of dependencies
-- First drop tables that reference others, then the base tables

-- 1. Drop paper_annotations table
DROP TABLE IF EXISTS public.paper_annotations CASCADE;

-- 2. Drop reading_progress table
DROP TABLE IF EXISTS public.reading_progress CASCADE;

-- 3. Drop note_tags table
DROP TABLE IF EXISTS public.note_tags CASCADE;

-- 4. Drop notes table (this may have foreign keys from other tables)
DROP TABLE IF EXISTS public.notes CASCADE;

-- Note: CASCADE will automatically drop:
-- - All indexes on these tables
-- - All foreign key constraints referencing these tables
-- - All RLS policies on these tables


