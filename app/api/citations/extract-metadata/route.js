import { NextResponse } from "next/server";
import { extractMetadataFromPDFText } from "../tree/route.js";
import pdf from 'pdf-parse/lib/pdf-parse.js';

export async function POST(request) {
  try {
    const { pdfContent, filename } = await request.json();

    if (!pdfContent) {
      return NextResponse.json({ error: "PDF content is required" }, { status: 400 });
    }

    console.log(`🔍 Extracting metadata from PDF: ${filename || 'unknown'}`);

    // Convert base64 to buffer
    const pdfBuffer = Buffer.from(pdfContent, 'base64');

    // Extract text from PDF
    const data = await pdf(pdfBuffer);
    const rawText = data.text;

    if (!rawText || rawText.length === 0) {
      return NextResponse.json({ error: "Could not extract text from PDF" }, { status: 400 });
    }

    // Extract metadata using our enhanced function
    const metadata = extractMetadataFromPDFText(rawText, filename || 'uploaded.pdf');

    console.log(`✅ Metadata extraction complete:`, {
      title: metadata.title ? 'Found' : 'Not found',
      authors: metadata.authors.length,
      abstract: metadata.abstract ? 'Found' : 'Not found'
    });

    return NextResponse.json(metadata);

  } catch (error) {
    console.error("❌ Metadata extraction error:", error);
    return NextResponse.json({
      error: "Failed to extract metadata",
      details: error.message
    }, { status: 500 });
  }
}
