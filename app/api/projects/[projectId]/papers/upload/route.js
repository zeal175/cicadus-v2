import { NextResponse } from "next/server";
import { requireAuth } from '@/lib/authGuard';
import { summarizeAndDetectPaperConflicts } from '@/lib/paperIngestionWorkflow';
import { extractAndStorePaperContent } from '@/lib/paperContentService';
import { buildCitationContexts, ingestPaperPages, parseAndStoreReferences } from '@/lib/pageIndexingService';
import { syncParsedReferencesToCitationTree } from '@/lib/logosReferenceTreeSync';
import { uploadPDFToStorage } from '@/lib/storage';
import { extractMetadataFromPDFText } from '@/app/api/citations/tree/route.js';
import pdf from 'pdf-parse/lib/pdf-parse.js';

function getOptionalStatusUpdate(status, error = null) {
  return {
    ingestion_status: status,
    ingestion_error: error,
    updated_at: new Date().toISOString(),
  };
}

async function tryUpdateIngestionStatus(supabase, savedPaperId, status, error = null) {
  try {
    await supabase
      .from('saved_papers')
      .update(getOptionalStatusUpdate(status, error))
      .eq('id', savedPaperId);
  } catch (e) {
    // Older DBs may not have the optional metadata columns until the migration runs.
    console.warn('Could not update paper ingestion status:', e?.message || e);
  }
}

async function processPdfFile({ file, title, project, projectId, user, supabase }) {
  if (!file || file.type !== 'application/pdf') {
    throw new Error(`${file?.name || 'File'} is not a PDF`);
  }

  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  let pdfText = '';
  let extractedMetadata = {
    title: title || file.name.replace(/\.pdf$/i, ''),
    description: null,
    authors: [],
  };

  try {
    const pdfData = await pdf(buffer);
    pdfText = pdfData.text;

    if (!title) {
      const extracted = extractMetadataFromPDFText(pdfText, file.name, {
        pdfInfo: pdfData.info && typeof pdfData.info === 'object' ? pdfData.info : {},
      });
      extractedMetadata = {
        title: extracted.title || file.name.replace(/\.pdf$/i, ''),
        description: extracted.abstract || null,
        authors: extracted.authors || [],
      };
    }
  } catch (parseError) {
    console.error('Error parsing PDF:', parseError);
  }

  const pdfUrl = await uploadPDFToStorage(buffer, file.name, user.id);

  const citationTree = {
    title: extractedMetadata.title,
    authors: extractedMetadata.authors,
    abstract: extractedMetadata.description || '',
    year: new Date().getFullYear(),
    pdfUrl: pdfUrl,
    pdfContent: pdfText.substring(0, 10000)
  };

  const insertData = {
    user_id: user.id,
    name: extractedMetadata.title,
    description: extractedMetadata.description || null,
    citation_tree: citationTree,
    root_paper_id: null,
    upload_source: 'pdf_upload',
    pdf_storage_url: pdfUrl,
    ingestion_status: 'processing',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };

  let { data: savedPaper, error: paperError } = await supabase
    .from('saved_papers')
    .insert(insertData)
    .select()
    .single();

  if (paperError) {
    const missingOptionalColumn =
      paperError.message?.includes('upload_source') ||
      paperError.message?.includes('pdf_storage_url') ||
      paperError.message?.includes('ingestion_status') ||
      paperError.message?.includes('ingestion_error');
    if (missingOptionalColumn) {
      console.warn('saved_papers metadata columns are not migrated yet; retrying legacy insert');
      const {
        upload_source,
        pdf_storage_url,
        ingestion_status,
        ingestion_error,
        ...legacyInsertData
      } = insertData;
      const retry = await supabase
        .from('saved_papers')
        .insert(legacyInsertData)
        .select()
        .single();
      savedPaper = retry.data;
      paperError = retry.error;
    }
  }

  if (paperError) {
    console.error('Error creating saved paper:', paperError);
    throw new Error('Failed to create paper');
  }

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
    throw new Error('Failed to add paper to project');
  }

  const indexingTasks = [];
  let pageIndexingSucceeded = false;
  if (buffer.length > 0) {
    indexingTasks.push(
      ingestPaperPages(savedPaper.id, buffer, user.id)
        .then(async (pages) => {
          const referencePages = (pages || []).filter((page) => page.section_type === 'references');
          const references = await parseAndStoreReferences(savedPaper.id, referencePages);
          await syncParsedReferencesToCitationTree(supabase, savedPaper.id, references);
          await buildCitationContexts(savedPaper.id, pages || [], references || []);
          pageIndexingSucceeded = true;
          if (!project.auto_summarize) {
            await tryUpdateIngestionStatus(supabase, savedPaper.id, 'indexed');
          }
        })
        .catch(async (err) => {
          console.error('Error indexing paper pages:', err);
          await tryUpdateIngestionStatus(supabase, savedPaper.id, 'failed', err?.message || 'Indexing failed');
        })
    );
  }

  if (pdfUrl && pdfText) {
    indexingTasks.push(
      extractAndStorePaperContent(savedPaper.id, pdfUrl, user.id, pdfText)
        .catch(err => console.error('Error extracting paper content:', err))
    );
  }

  const indexingComplete = Promise.allSettled(indexingTasks);
  if (project.auto_summarize) {
    indexingComplete
      .then(() => {
        if (!pageIndexingSucceeded) return null;
        return summarizeAndDetectPaperConflicts({
          savedPaperId: savedPaper.id,
          citationTree,
          userId: user.id,
        });
      })
      .catch(err => console.error('Error enriching paper:', err));
  }

  return { paper: savedPaper, projectPaper };
}

// POST - Upload PDF directly to project
export async function POST(request, { params }) {
  try {
    const authResult = await requireAuth();
    if (authResult.error) return authResult.error;
    const { user, supabase } = authResult;
    const { projectId } = await params;
    
    const formData = await request.formData();
    const singleFile = formData.get('file');
    const multipleFiles = formData.getAll('files').filter(Boolean);
    const files = multipleFiles.length > 0 ? multipleFiles : (singleFile ? [singleFile] : []);
    const title = formData.get('title') || null;
    
    if (files.length === 0) {
      return NextResponse.json({ error: 'Please upload at least one PDF file' }, { status: 400 });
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

    const results = [];
    const errors = [];

    for (const file of files) {
      try {
        const result = await processPdfFile({
          file,
          title: files.length === 1 ? title : null,
          project,
          projectId,
          user,
          supabase,
        });
        results.push(result);
      } catch (err) {
        console.error(`Error processing ${file?.name || 'PDF'}:`, err);
        errors.push({ fileName: file?.name || 'Unknown PDF', error: err.message || 'Upload failed' });
      }
    }

    if (results.length === 0) {
      return NextResponse.json({ error: 'Failed to upload PDFs', errors }, { status: 500 });
    }

    if (files.length === 1) {
      return NextResponse.json({
        paper: results[0].paper,
        projectPaper: results[0].projectPaper,
        errors,
        message: errors.length
          ? 'Paper uploaded, but some background processing failed'
          : 'Paper uploaded and added to project successfully'
      });
    }

    return NextResponse.json({
      papers: results.map((r) => r.paper),
      projectPapers: results.map((r) => r.projectPaper),
      errors,
      message: `${results.length} paper${results.length === 1 ? '' : 's'} uploaded and added to project${errors.length ? ` (${errors.length} failed)` : ''}`
    }, { status: errors.length ? 207 : 200 });
  } catch (error) {
    const { handleApiError } = await import('@/lib/apiErrorHandler')
    return handleApiError(error, 'papers-upload')
  }
}


