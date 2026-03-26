-- Page-Indexed RAG Tables
-- Stores structured, per-page PDF content for retrieval, citation context, and Gemini prompts

-- Table 1: paper_pages
-- One row per page per paper. Core retrieval unit.
CREATE TABLE IF NOT EXISTS public.paper_pages (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    saved_paper_id UUID REFERENCES public.saved_papers(id) ON DELETE CASCADE NOT NULL,
    page_number INTEGER NOT NULL,
    content TEXT NOT NULL,
    section_type TEXT DEFAULT 'body',
    section_heading TEXT,
    page_summary TEXT,
    citations_on_page JSONB DEFAULT '[]'::jsonb,
    font_meta JSONB DEFAULT '{}'::jsonb,
    token_count INTEGER DEFAULT 0,
    search_vector TSVECTOR,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(saved_paper_id, page_number)
);

CREATE INDEX IF NOT EXISTS idx_paper_pages_search ON paper_pages USING GIN(search_vector);
CREATE INDEX IF NOT EXISTS idx_paper_pages_paper_id ON paper_pages(saved_paper_id);
CREATE INDEX IF NOT EXISTS idx_paper_pages_section ON paper_pages(saved_paper_id, section_type);

-- Table 2: paper_references
-- Parsed references from the reference section. One row per reference per paper.
CREATE TABLE IF NOT EXISTS public.paper_references (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    saved_paper_id UUID REFERENCES public.saved_papers(id) ON DELETE CASCADE NOT NULL,
    ref_number INTEGER,
    raw_text TEXT NOT NULL,
    title TEXT,
    authors JSONB DEFAULT '[]'::jsonb,
    year INTEGER,
    doi TEXT,
    url TEXT,
    venue TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(saved_paper_id, ref_number)
);

CREATE INDEX IF NOT EXISTS idx_paper_references_paper_id ON paper_references(saved_paper_id);

-- Table 3: citation_contexts
-- Pre-computed citation contexts. Links a citation marker on a page to its reference.
CREATE TABLE IF NOT EXISTS public.citation_contexts (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    saved_paper_id UUID REFERENCES public.saved_papers(id) ON DELETE CASCADE NOT NULL,
    reference_id UUID REFERENCES public.paper_references(id) ON DELETE CASCADE,
    page_id UUID REFERENCES public.paper_pages(id) ON DELETE CASCADE,
    citation_marker TEXT NOT NULL,
    context_text TEXT NOT NULL,
    page_number INTEGER,
    section_type TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_citation_contexts_paper_id ON citation_contexts(saved_paper_id);
CREATE INDEX IF NOT EXISTS idx_citation_contexts_reference_id ON citation_contexts(reference_id);

-- Auto-populate tsvector via trigger
CREATE OR REPLACE FUNCTION paper_pages_search_vector_trigger() RETURNS trigger AS $$
BEGIN
    NEW.search_vector := to_tsvector('english', COALESCE(NEW.content, '') || ' ' || COALESCE(NEW.section_heading, ''));
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS tsvector_update_paper_pages ON paper_pages;
CREATE TRIGGER tsvector_update_paper_pages
    BEFORE INSERT OR UPDATE ON paper_pages
    FOR EACH ROW EXECUTE FUNCTION paper_pages_search_vector_trigger();

-- RPC function for ranked full-text search used by pageIndexingService.js
CREATE OR REPLACE FUNCTION search_paper_pages(
    query_text TEXT,
    paper_ids UUID[],
    exclude_sections TEXT[] DEFAULT ARRAY['references'],
    section_filter TEXT DEFAULT NULL,
    result_limit INTEGER DEFAULT 15
) RETURNS TABLE (
    id UUID,
    saved_paper_id UUID,
    page_number INTEGER,
    content TEXT,
    section_type TEXT,
    section_heading TEXT,
    page_summary TEXT,
    citations_on_page JSONB,
    font_meta JSONB,
    token_count INTEGER,
    created_at TIMESTAMPTZ,
    paper_title TEXT,
    rank REAL
) LANGUAGE plpgsql AS $$
BEGIN
    RETURN QUERY
    SELECT
        pp.id,
        pp.saved_paper_id,
        pp.page_number,
        pp.content,
        pp.section_type,
        pp.section_heading,
        pp.page_summary,
        pp.citations_on_page,
        pp.font_meta,
        pp.token_count,
        pp.created_at,
        sp.name AS paper_title,
        ts_rank(pp.search_vector, plainto_tsquery('english', query_text)) AS rank
    FROM paper_pages pp
    JOIN saved_papers sp ON sp.id = pp.saved_paper_id
    WHERE pp.saved_paper_id = ANY(paper_ids)
      AND pp.section_type != ALL(exclude_sections)
      AND (section_filter IS NULL OR pp.section_type = section_filter)
      AND pp.search_vector @@ plainto_tsquery('english', query_text)
    ORDER BY rank DESC
    LIMIT result_limit;
END;
$$;
