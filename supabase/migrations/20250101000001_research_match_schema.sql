-- UBC Research Match MVP Schema
-- Create enums and tables for student-lab matching platform

-- Create enums
CREATE TYPE user_role AS ENUM ('student', 'pi');
CREATE TYPE task_status AS ENUM ('draft', 'open', 'closed');
CREATE TYPE application_status AS ENUM ('submitted', 'shortlist', 'rejected', 'accepted', 'completed');
CREATE TYPE entity_type AS ENUM ('task', 'lab');

-- Create profiles_ext table (extension of auth.users)
CREATE TABLE profiles_ext (
    user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    role user_role NOT NULL,
    is_domain_verified BOOLEAN NOT NULL DEFAULT false,
    display_name TEXT,
    department TEXT,
    orcid TEXT, -- nullable, PI only
    timezone TEXT DEFAULT 'America/Vancouver',
    resume_path TEXT, -- nullable
    transcript_path TEXT, -- nullable
    gpa_redacted BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create taxonomy tables
CREATE TABLE taxonomy_topics (
    id SERIAL PRIMARY KEY,
    slug TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    synonyms JSONB DEFAULT '[]'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE taxonomy_skills (
    id SERIAL PRIMARY KEY,
    slug TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    synonyms JSONB DEFAULT '[]'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create student profile tables
CREATE TABLE student_skills (
    user_id UUID REFERENCES profiles_ext(user_id) ON DELETE CASCADE,
    skill_id INTEGER REFERENCES taxonomy_skills(id) ON DELETE CASCADE,
    level SMALLINT NOT NULL CHECK (level >= 1 AND level <= 5),
    PRIMARY KEY (user_id, skill_id)
);

CREATE TABLE student_topics (
    user_id UUID REFERENCES profiles_ext(user_id) ON DELETE CASCADE,
    topic_id INTEGER REFERENCES taxonomy_topics(id) ON DELETE CASCADE,
    interest_level SMALLINT NOT NULL CHECK (interest_level >= 1 AND interest_level <= 5),
    PRIMARY KEY (user_id, topic_id)
);

CREATE TABLE student_availability (
    user_id UUID PRIMARY KEY REFERENCES profiles_ext(user_id) ON DELETE CASCADE,
    weekly_hours INTEGER NOT NULL DEFAULT 0 CHECK (weekly_hours >= 0),
    timeslots JSONB DEFAULT '[]'::jsonb,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create labs table
CREATE TABLE labs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_user_id UUID NOT NULL REFERENCES profiles_ext(user_id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    department TEXT,
    website TEXT,
    orcid_primary TEXT,
    description TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create lab topics table
CREATE TABLE lab_topics (
    lab_id UUID REFERENCES labs(id) ON DELETE CASCADE,
    topic_id INTEGER REFERENCES taxonomy_topics(id) ON DELETE CASCADE,
    confidence SMALLINT NOT NULL CHECK (confidence >= 1 AND confidence <= 5),
    PRIMARY KEY (lab_id, topic_id)
);

-- Create lab publications table
CREATE TABLE lab_publications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lab_id UUID NOT NULL REFERENCES labs(id) ON DELETE CASCADE,
    doi TEXT,
    title TEXT NOT NULL,
    abstract TEXT,
    year INTEGER,
    sources JSONB DEFAULT '{}'::jsonb,
    topics INTEGER[] DEFAULT '{}',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create micro_tasks table
CREATE TABLE micro_tasks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lab_id UUID NOT NULL REFERENCES labs(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    topics INTEGER[] DEFAULT '{}',
    skills INTEGER[] DEFAULT '{}',
    duration_hours INTEGER NOT NULL CHECK (duration_hours <= 10),
    is_paid BOOLEAN DEFAULT false,
    status task_status DEFAULT 'open',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create applications table
CREATE TABLE applications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    task_id UUID NOT NULL REFERENCES micro_tasks(id) ON DELETE CASCADE,
    applicant_user_id UUID NOT NULL REFERENCES profiles_ext(user_id) ON DELETE CASCADE,
    status application_status DEFAULT 'submitted',
    cold_email_template JSONB,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(task_id, applicant_user_id)
);

-- Create match_scores table (optional cache)
CREATE TABLE match_scores (
    student_id UUID REFERENCES profiles_ext(user_id) ON DELETE CASCADE,
    entity_type entity_type NOT NULL,
    entity_id UUID NOT NULL,
    score NUMERIC NOT NULL,
    computed_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    PRIMARY KEY (student_id, entity_type, entity_id)
);

-- Create indexes for performance
CREATE INDEX idx_profiles_ext_role ON profiles_ext(role);
CREATE INDEX idx_profiles_ext_domain_verified ON profiles_ext(is_domain_verified);
CREATE INDEX idx_micro_tasks_status ON micro_tasks(status);
CREATE INDEX idx_micro_tasks_lab_id ON micro_tasks(lab_id);
CREATE INDEX idx_applications_applicant ON applications(applicant_user_id);
CREATE INDEX idx_applications_task ON applications(task_id);
CREATE INDEX idx_lab_publications_lab_id ON lab_publications(lab_id);
CREATE INDEX idx_lab_publications_year ON lab_publications(year);

-- Create updated_at trigger function
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ language 'plpgsql';

-- Add updated_at triggers
CREATE TRIGGER update_profiles_ext_updated_at BEFORE UPDATE ON profiles_ext
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_student_availability_updated_at BEFORE UPDATE ON student_availability
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_labs_updated_at BEFORE UPDATE ON labs
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_micro_tasks_updated_at BEFORE UPDATE ON micro_tasks
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_applications_updated_at BEFORE UPDATE ON applications
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

