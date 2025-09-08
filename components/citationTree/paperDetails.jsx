import { FileText, Download, Share2, Route, ExternalLink, Link as LinkIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { cn } from "@/lib/utils"

// Helper function to get relationship descriptions
function getRelationshipDescription(relationship) {
  const descriptions = {
    "background": "Provides essential context or foundational knowledge for the main paper.",
    "methodology": "Contributes methods, techniques, or approaches used in the main paper.",
    "result": "Offers findings or outcomes that support or contrast with the main paper.",
    "application": "Demonstrates practical uses or implementations related to the main paper.",
    "extension": "Builds upon or extends the concepts presented in the main paper.",
  };

  return descriptions[relationship] || "Related to the main paper in various aspects.";
}

// Helper function to generate paper links
function getPaperLinks(paper) {
  const links = [];

  // DOI link
  if (paper.doi) {
    if (paper.doi.startsWith('http')) {
      links.push({ type: 'DOI', url: paper.doi, label: 'View on Publisher' });
    } else {
      links.push({ type: 'DOI', url: `https://doi.org/${paper.doi}`, label: 'View on DOI' });
    }
  }

  // arXiv link (if available)
  if (paper.url && paper.url.includes('arxiv.org')) {
    links.push({ type: 'arXiv', url: paper.url, label: 'View on arXiv' });
  }

  // Semantic Scholar link (if DOI exists)
  if (paper.doi) {
    const semanticScholarUrl = paper.doi.startsWith('http')
      ? `https://www.semanticscholar.org/search?q=${encodeURIComponent(paper.doi)}`
      : `https://www.semanticscholar.org/search?q=${encodeURIComponent(paper.doi)}`;
    links.push({ type: 'Semantic Scholar', url: semanticScholarUrl, label: 'View on Semantic Scholar' });
  }

  // Google Scholar link
  const googleScholarUrl = `https://scholar.google.com/scholar?q=${encodeURIComponent(paper.title || '')}`;
  links.push({ type: 'Google Scholar', url: googleScholarUrl, label: 'Search on Google Scholar' });

  return links;
}

// Helper function to get paper URL for PDF download
function getPaperPdfUrl(paper) {
  if (paper.url && paper.url.includes('arxiv.org')) {
    return paper.url.replace('/abs/', '/pdf/') + '.pdf';
  }
  if (paper.doi) {
    return `https://doi.org/${paper.doi}`;
  }
  return null;
}

export default function PaperDetails({ paper }) {
  if (!paper) {
    return (
      <div className="h-full flex items-center justify-center p-6 text-center">
        <div className="max-w-xs">
          <FileText className="h-12 w-12 text-gray-700 mx-auto mb-4" />
          <h3 className="text-lg font-medium text-gray-400">No Paper Selected</h3>
          <p className="text-sm text-gray-500 mt-2">Click on any paper in the citation tree to view its details here</p>
        </div>
      </div>
    )
  }

  return (
    <div className="p-4 h-full overflow-auto max-h-[75vh]">
      <Tabs defaultValue="details">
        <TabsList className="w-full bg-gray-800">
          <TabsTrigger value="details" className="flex-1">
            Details
          </TabsTrigger>
          <TabsTrigger value="abstract" className="flex-1">
            Abstract
          </TabsTrigger>
          <TabsTrigger value="metrics" className="flex-1">
            Metrics
          </TabsTrigger>
        </TabsList>

        <TabsContent value="details" className="mt-4 space-y-4">
          <div>
            <h2 className="text-lg font-medium text-white">{paper.title}</h2>
            <p className="text-sm text-gray-400 mt-1">
              {paper.authors && paper.authors.length > 0 ? paper.authors : "No authors found"}
            </p>
            <div className="flex items-center gap-2 mt-2 flex-wrap">
              <Badge className="bg-gray-800 text-gray-300 hover:bg-gray-700">
                {paper.year || "No year"}
              </Badge>
              <Badge variant="outline" className="text-emerald-400 border-emerald-900">
                {paper.citations} citations
              </Badge>
              
              {/* Semantic relationship badge */}
              {paper.relationship && (
                <Badge
                  className={cn(
                    paper.relationship === "background" && "bg-blue-900/60 text-blue-300 border-blue-800",
                    paper.relationship === "methodology" && "bg-purple-900/60 text-purple-300 border-purple-800",
                    paper.relationship === "result" && "bg-amber-900/60 text-amber-300 border-amber-800",
                    paper.relationship === "application" && "bg-green-900/60 text-green-300 border-green-800",
                    paper.relationship === "extension" && "bg-rose-900/60 text-rose-300 border-rose-800",
                    !["background", "methodology", "result", "application", "extension"].includes(paper.relationship) && 
                      "bg-gray-800/60 text-gray-300 border-gray-700"
                  )}
                >
                  {paper.relationship ? paper.relationship.charAt(0).toUpperCase() + paper.relationship.slice(1) : "Related"}
                </Badge>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs text-gray-500 uppercase">Journal</div>
            <p className="text-sm text-gray-300">{paper.journal}</p>
          </div>

          {paper.doi && (
            <div className="space-y-2">
              <div className="text-xs text-gray-500 uppercase">DOI</div>
              <div className="flex items-center gap-2">
                <p className="text-sm text-gray-300 flex-1">{paper.doi}</p>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-6 w-6 p-0 text-blue-400 hover:text-blue-300"
                  onClick={() => window.open(paper.doi.startsWith('http') ? paper.doi : `https://doi.org/${paper.doi}`, '_blank')}
                >
                  <ExternalLink className="h-3 w-3" />
                </Button>
              </div>
            </div>
          )}

          {/* Links Section */}
          <div className="space-y-2">
            <div className="text-xs text-gray-500 uppercase flex items-center gap-1">
              <LinkIcon className="h-3 w-3" />
              Links
            </div>
            <div className="space-y-1">
              {getPaperLinks(paper).map((link, index) => (
                <Button
                  key={index}
                  variant="ghost"
                  size="sm"
                  className="w-full justify-start text-xs text-blue-400 hover:text-blue-300 hover:bg-gray-800/50 p-2 h-8"
                  onClick={() => window.open(link.url, '_blank')}
                >
                  <ExternalLink className="h-3 w-3 mr-2 flex-shrink-0" />
                  <span className="truncate">{link.label}</span>
                  <Badge variant="outline" className="ml-auto text-xs py-0 px-1 h-4 border-gray-600 text-gray-400">
                    {link.type}
                  </Badge>
                </Button>
              ))}
            </div>
          </div>
          
          {paper.relationship && (
            <div className="space-y-2">
              <div className="text-xs text-gray-500 uppercase">Semantic Relationship</div>
              <div className="flex items-center gap-2">
                <Badge
                  className={cn(
                    "px-2 py-1",
                    paper.relationship === "background" && "bg-blue-900/60 text-blue-300 border-blue-800",
                    paper.relationship === "methodology" && "bg-purple-900/60 text-purple-300 border-purple-800",
                    paper.relationship === "result" && "bg-amber-900/60 text-amber-300 border-amber-800",
                    paper.relationship === "application" && "bg-green-900/60 text-green-300 border-green-800",
                    paper.relationship === "extension" && "bg-rose-900/60 text-rose-300 border-rose-800",
                    !["background", "methodology", "result", "application", "extension"].includes(paper.relationship) && 
                      "bg-gray-800/60 text-gray-300 border-gray-700"
                  )}
                >
                  {paper.relationship.charAt(0).toUpperCase() + paper.relationship.slice(1)}
                </Badge>
                <p className="text-sm text-gray-300">
                  {getRelationshipDescription(paper.relationship)}
                </p>
              </div>
            </div>
          )}

          <div className="pt-4 flex gap-2">
            {getPaperPdfUrl(paper) && (
              <Button
                variant="outline"
                size="sm"
                className="border-gray-700 bg-gray-800 hover:bg-gray-700 text-xs"
                onClick={() => window.open(getPaperPdfUrl(paper), '_blank')}
              >
                <Download className="h-3.5 w-3.5 mr-1" /> Download PDF
              </Button>
            )}
            <Button variant="outline" size="sm" className="border-gray-700 bg-gray-800 hover:bg-gray-700 text-xs">
              <Share2 className="h-3.5 w-3.5 mr-1" /> Share
            </Button>
          </div>
        </TabsContent>

        <TabsContent value="abstract" className="mt-4">
          <div className="text-xs text-gray-500 uppercase mb-2">Abstract</div>
          <p className="text-sm text-gray-300 leading-relaxed">
            {paper.abstract && paper.abstract.trim() ? paper.abstract : "No abstract available."}
          </p>
        </TabsContent>

        <TabsContent value="metrics" className="mt-4">
          <div className="space-y-4">
            <div>
              <div className="text-xs text-gray-500 uppercase mb-2">Citation Count</div>
              <div className="text-2xl font-bold text-emerald-400">{paper.citations}</div>
            </div>

            <div>
              <div className="text-xs text-gray-500 uppercase mb-2">Publication Age</div>
              <div className="text-2xl font-bold text-gray-300">{new Date().getFullYear() - paper.year} years</div>
            </div>

            <div>
              <div className="text-xs text-gray-500 uppercase mb-2">Citations per Year</div>
              <div className="text-2xl font-bold text-gray-300">
                {Math.round((paper.citations / (new Date().getFullYear() - paper.year)) * 10) / 10}
              </div>
            </div>

            <div>
              <div className="text-xs text-gray-500 uppercase mb-2">In Optimal Path</div>
              <div className="text-sm font-medium">
                {paper.isOptimalPath ? (
                  <span className="text-emerald-400 flex items-center gap-1">
                    <Route className="h-4 w-4" /> Yes
                  </span>
                ) : (
                  <span className="text-gray-400">No</span>
                )}
              </div>
            </div>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  )
}

