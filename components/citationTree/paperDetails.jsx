import { FileText, Download, Share2, Route } from "lucide-react"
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
            <p className="text-sm text-gray-400 mt-1">{paper.authors}</p>
            <div className="flex items-center gap-2 mt-2 flex-wrap">
              <Badge className="bg-gray-800 text-gray-300 hover:bg-gray-700">{paper.year}</Badge>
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

          <div className="space-y-2">
            <div className="text-xs text-gray-500 uppercase">DOI</div>
            <p className="text-sm text-gray-300">{paper.doi}</p>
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
            <Button variant="outline" size="sm" className="border-gray-700 bg-gray-800 hover:bg-gray-700 text-xs">
              <Download className="h-3.5 w-3.5 mr-1" /> Download PDF
            </Button>
            <Button variant="outline" size="sm" className="border-gray-700 bg-gray-800 hover:bg-gray-700 text-xs">
              <Share2 className="h-3.5 w-3.5 mr-1" /> Share
            </Button>
          </div>
        </TabsContent>

        <TabsContent value="abstract" className="mt-4">
          <div className="text-xs text-gray-500 uppercase mb-2">Abstract</div>
          <p className="text-sm text-gray-300 leading-relaxed">{paper.abstract}</p>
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

