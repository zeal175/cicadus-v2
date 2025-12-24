import { NextResponse } from "next/server";
import { createRouteHandlerClient } from '@supabase/auth-helpers-nextjs';
import { cookies } from 'next/headers';
import { generatePaperSummary } from '@/lib/paperSummarizationService';
import { extractAndStorePaperContent } from '@/lib/paperContentService';
import { uploadPDFToStorage } from '@/lib/storage';
import pdf from 'pdf-parse/lib/pdf-parse.js';

// Helper function to get authenticated user
async function getAuthenticatedUser() {
  const cookieStore = await cookies();
  const supabase = createRouteHandlerClient({ cookies: () => cookieStore });
  const { data: { user }, error } = await supabase.auth.getUser();
  
  if (error || !user) {
    throw new Error('Authentication required');
  }
  
  return { user, supabase };
}

// Extract metadata from PDF text
function extractMetadataFromPDFText(text, filename) {
  const lines = text.split('\n').filter(line => line.trim().length > 0);
  
  // Try to extract title (usually first few non-empty lines)
  let title = filename.replace('.pdf', '').replace(/_/g, ' ');
  let description = null;
  let authors = [];
  
  // Look for title in first 10 lines
  for (let i = 0; i < Math.min(10, lines.length); i++) {
    const line = lines[i].trim();
    if (line.length > 10 && line.length < 200 && !line.match(/^\d+$/)) {
      title = line;
      break;
    }
  }
  
  // Look for abstract or description
  const abstractIndex = text.toLowerCase().indexOf('abstract');
  if (abstractIndex !== -1) {
    const abstractText = text.substring(abstractIndex, abstractIndex + 500);
    const abstractMatch = abstractText.match(/abstract[\s\S]{0,50}(.{100,400})/i);
    if (abstractMatch) {
      description = abstractMatch[1].trim().substring(0, 500);
    }
  }
  
  return { title, description, authors };
}

// POST - Upload PDF directly to project
export async function POST(request, { params }) {
  try {
    const { user, supabase } = await getAuthenticatedUser();
    const { projectId } = await params;
    
    // Get form data
    const formData = await request.formData();
    const file = formData.get('file');
    const title = formData.get('title') || null;
    
    if (!file || file.type !== 'application/pdf') {
      return NextResponse.json({ error: 'Please upload a PDF file' }, { status: 400 });
    }

    // Verify project exists and belongs to user
    const { data: project, error: projectError } = await supabase
      .from('projects')
      .select('*')
      .eq('id', projectId)
      .eq('user_id', user.id)
      .single();

    if (projectError || !project) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 });
    }

    // Convert file to buffer
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    
    // Extract text from PDF
    let pdfText = '';
    let extractedMetadata = { title: title || file.name.replace('.pdf', ''), description: null, authors: [] };
    
    try {
      const pdfData = await pdf(buffer);
      pdfText = pdfData.text;
      
      // Extract metadata from text
      if (!title) {
        extractedMetadata = extractMetadataFromPDFText(pdfText, file.name);
      }
    } catch (parseError) {
      console.error('Error parsing PDF:', parseError);
      // Continue with filename as title if parsing fails
    }

    // Upload PDF to storage
    const pdfUrl = await uploadPDFToStorage(buffer, file.name, user.id);
    
    // Create citation tree structure
    const citationTree = {
      title: extractedMetadata.title,
      authors: extractedMetadata.authors,
      abstract: extractedMetadata.description || '',
      year: new Date().getFullYear(),
      pdfUrl: pdfUrl,
      pdfContent: pdfText.substring(0, 10000) // Store first 10k chars as preview
    };

    // Create saved paper
    const insertData = {
      user_id: user.id,
      name: extractedMetadata.title,
      description: extractedMetadata.description || null,
      citation_tree: citationTree,
      root_paper_id: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };

    const { data: savedPaper, error: paperError } = await supabase
      .from('saved_papers')
      .insert(insertData)
      .select()
      .single();

    if (paperError) {
      console.error('Error creating saved paper:', paperError);
      return NextResponse.json({ error: 'Failed to create paper' }, { status: 500 });
    }

    // Add paper to project
    const { data: projectPaper, error: addError } = await supabase
      .from('project_papers')
      .insert({
        project_id: projectId,
        saved_paper_id: savedPaper.id,
        user_id: user.id,
        relevance_score: 3,
        added_at: new Date().toISOString()
      })
      .select()
      .single();

    if (addError) {
      console.error('Error adding paper to project:', addError);
      return NextResponse.json({ error: 'Failed to add paper to project' }, { status: 500 });
    }

    // Extract and store full PDF content (async, don't wait)
    if (pdfUrl && pdfText) {
      extractAndStorePaperContent(savedPaper.id, pdfUrl, user.id, pdfText)
        .catch(err => console.error('Error extracting paper content:', err));
    }

    // Generate summary if auto_summarize is enabled (async, don't wait)
    if (project.auto_summarize) {
      generatePaperSummary(savedPaper.id, citationTree, user.id)
        .catch(err => console.error('Error generating summary:', err));
    }

    return NextResponse.json({ 
      paper: savedPaper,
      projectPaper: projectPaper,
      message: 'Paper uploaded and added to project successfully' 
    });
  } catch (error) {
    console.error('Error uploading paper:', error);
    return NextResponse.json({ error: error.message || 'Failed to upload paper' }, { status: 500 });
  }
}


