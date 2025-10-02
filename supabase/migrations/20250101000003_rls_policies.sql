-- RLS Policies for UBC Research Match MVP
-- Enable RLS on all tables and create appropriate policies

-- Enable RLS on all tables
ALTER TABLE profiles_ext ENABLE ROW LEVEL SECURITY;
ALTER TABLE student_skills ENABLE ROW LEVEL SECURITY;
ALTER TABLE student_topics ENABLE ROW LEVEL SECURITY;
ALTER TABLE student_availability ENABLE ROW LEVEL SECURITY;
ALTER TABLE labs ENABLE ROW LEVEL SECURITY;
ALTER TABLE lab_topics ENABLE ROW LEVEL SECURITY;
ALTER TABLE lab_publications ENABLE ROW LEVEL SECURITY;
ALTER TABLE micro_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE match_scores ENABLE ROW LEVEL SECURITY;

-- Taxonomy tables are read-only for all authenticated users
ALTER TABLE taxonomy_topics ENABLE ROW LEVEL SECURITY;
ALTER TABLE taxonomy_skills ENABLE ROW LEVEL SECURITY;

-- Profiles_ext policies
CREATE POLICY "Users can view their own profile" ON profiles_ext
    FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can update their own profile" ON profiles_ext
    FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "Users can insert their own profile" ON profiles_ext
    FOR INSERT WITH CHECK (auth.uid() = user_id);

-- Student skills policies
CREATE POLICY "Users can view their own skills" ON student_skills
    FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can manage their own skills" ON student_skills
    FOR ALL USING (auth.uid() = user_id);

-- Student topics policies
CREATE POLICY "Users can view their own topics" ON student_topics
    FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can manage their own topics" ON student_topics
    FOR ALL USING (auth.uid() = user_id);

-- Student availability policies
CREATE POLICY "Users can view their own availability" ON student_availability
    FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can manage their own availability" ON student_availability
    FOR ALL USING (auth.uid() = user_id);

-- Labs policies
CREATE POLICY "Users can view their own labs" ON labs
    FOR SELECT USING (auth.uid() = owner_user_id);

CREATE POLICY "Users can manage their own labs" ON labs
    FOR ALL USING (auth.uid() = owner_user_id);

-- Lab topics policies (read-only for all, manage for lab owners)
CREATE POLICY "Anyone can view lab topics" ON lab_topics
    FOR SELECT USING (true);

CREATE POLICY "Lab owners can manage their lab topics" ON lab_topics
    FOR ALL USING (
        EXISTS (
            SELECT 1 FROM labs 
            WHERE labs.id = lab_topics.lab_id 
            AND labs.owner_user_id = auth.uid()
        )
    );

-- Lab publications policies (read-only for all, manage for lab owners)
CREATE POLICY "Anyone can view lab publications" ON lab_publications
    FOR SELECT USING (true);

CREATE POLICY "Lab owners can manage their lab publications" ON lab_publications
    FOR ALL USING (
        EXISTS (
            SELECT 1 FROM labs 
            WHERE labs.id = lab_publications.lab_id 
            AND labs.owner_user_id = auth.uid()
        )
    );

-- Micro tasks policies
CREATE POLICY "Domain verified users can view open tasks" ON micro_tasks
    FOR SELECT USING (
        status = 'open' AND
        EXISTS (
            SELECT 1 FROM profiles_ext 
            WHERE profiles_ext.user_id = auth.uid() 
            AND profiles_ext.is_domain_verified = true
        )
    );

CREATE POLICY "Lab owners can view their lab's tasks" ON micro_tasks
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM labs 
            WHERE labs.id = micro_tasks.lab_id 
            AND labs.owner_user_id = auth.uid()
        )
    );

CREATE POLICY "Lab owners can manage their lab's tasks" ON micro_tasks
    FOR ALL USING (
        EXISTS (
            SELECT 1 FROM labs 
            WHERE labs.id = micro_tasks.lab_id 
            AND labs.owner_user_id = auth.uid()
        )
    );

-- Applications policies
CREATE POLICY "Users can view their own applications" ON applications
    FOR SELECT USING (auth.uid() = applicant_user_id);

CREATE POLICY "Users can create their own applications" ON applications
    FOR INSERT WITH CHECK (auth.uid() = applicant_user_id);

CREATE POLICY "Lab owners can view applications for their tasks" ON applications
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM micro_tasks 
            JOIN labs ON labs.id = micro_tasks.lab_id
            WHERE micro_tasks.id = applications.task_id 
            AND labs.owner_user_id = auth.uid()
        )
    );

CREATE POLICY "Lab owners can update application status for their tasks" ON applications
    FOR UPDATE USING (
        EXISTS (
            SELECT 1 FROM micro_tasks 
            JOIN labs ON labs.id = micro_tasks.lab_id
            WHERE micro_tasks.id = applications.task_id 
            AND labs.owner_user_id = auth.uid()
        )
    );

-- Match scores policies (read-only for students)
CREATE POLICY "Students can view their own match scores" ON match_scores
    FOR SELECT USING (auth.uid() = student_id);

CREATE POLICY "System can manage match scores" ON match_scores
    FOR ALL USING (true); -- This will be restricted by service role in practice

-- Taxonomy policies (read-only for all authenticated users)
CREATE POLICY "Authenticated users can view topics" ON taxonomy_topics
    FOR SELECT USING (auth.role() = 'authenticated');

CREATE POLICY "Authenticated users can view skills" ON taxonomy_skills
    FOR SELECT USING (auth.role() = 'authenticated');

-- Create storage bucket policies
INSERT INTO storage.buckets (id, name, public) VALUES ('user-docs', 'user-docs', false);

-- Storage policies for user-docs bucket
CREATE POLICY "Users can upload their own documents" ON storage.objects
    FOR INSERT WITH CHECK (
        bucket_id = 'user-docs' 
        AND auth.uid()::text = (storage.foldername(name))[1]
    );

CREATE POLICY "Users can view their own documents" ON storage.objects
    FOR SELECT USING (
        bucket_id = 'user-docs' 
        AND auth.uid()::text = (storage.foldername(name))[1]
    );

CREATE POLICY "Users can update their own documents" ON storage.objects
    FOR UPDATE USING (
        bucket_id = 'user-docs' 
        AND auth.uid()::text = (storage.foldername(name))[1]
    );

CREATE POLICY "Users can delete their own documents" ON storage.objects
    FOR DELETE USING (
        bucket_id = 'user-docs' 
        AND auth.uid()::text = (storage.foldername(name))[1]
    );

