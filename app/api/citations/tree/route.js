import { NextResponse } from 'next/server'
import { buildCitationTree } from '@/lib/paper_search/citationGraph'

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url)
    const id = searchParams.get('id')
    const depth = searchParams.get('depth') || 2

    if (!id) {
      console.error('No paper ID provided to citation tree API')
      return NextResponse.json(
        { error: 'Paper ID is required' },
        { status: 400 }
      )
    }

    // Clean the ID - remove version numbers from arXiv IDs if present
    // This matches the fix we implemented in the citation building logic
    const cleanId = id.includes('arXiv:') 
      ? id.replace(/v\d+$/, '') 
      : id

    console.log(`Building citation tree for paper ID: ${cleanId} with depth: ${depth}`)

    // Build the citation tree with specified depth (or default to 2)
    // The buildCitationTree function now handles caching and fallbacks appropriately
    const citationTree = await buildCitationTree(cleanId, parseInt(depth))

    if (!citationTree) {
      console.error(`Failed to build citation tree for ID: ${cleanId}`)
      return NextResponse.json(
        { error: 'Could not build citation tree for the given paper ID' },
        { status: 404 }
      )
    }
    
    // Add some basic information even if children aren't available
    if (!citationTree.children || citationTree.children.length === 0) {
      console.log(`Citation tree for ${cleanId} has no children, adding empty array`)
      citationTree.children = []
    }
    
    // Ensure required properties exist
    citationTree.id = citationTree.id || cleanId
    citationTree.title = citationTree.title || 'Unknown Paper'
    citationTree.authors = citationTree.authors || []
    
    console.log(`Successfully built citation tree with ${citationTree.children?.length || 0} immediate children`)
    
    // More detailed logging to help debug issues
    console.log('First 5 children:', citationTree.children?.slice(0, 5).map(child => ({
      id: child.id,
      title: child.title || 'No title',
      hasAuthors: Array.isArray(child.authors) && child.authors.length > 0
    })))
    
    // Debug the structure
    console.log('Citation tree structure:', JSON.stringify({
      id: citationTree.id,
      title: citationTree.title,
      hasChildren: !!citationTree.children,
      childrenCount: citationTree.children?.length || 0
    }))
    
    // Create a response with no-cache headers to prevent browser caching
    const response = NextResponse.json(citationTree)
    
    // Add headers to prevent caching
    response.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate')
    response.headers.set('Pragma', 'no-cache')
    response.headers.set('Expires', '0')
    response.headers.set('Surrogate-Control', 'no-store')
    
    return response
  } catch (error) {
    console.error('Error in citation tree API:', error)
    return NextResponse.json(
      { 
        error: 'Failed to fetch citation data', 
        message: error.message,
        stack: process.env.NODE_ENV === 'development' ? error.stack : undefined 
      },
      { status: 500 }
    )
  }
}
