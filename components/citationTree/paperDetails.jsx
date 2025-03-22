import { FileText, Download, Share2, Route } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"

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
            <div className="flex items-center gap-2 mt-2">
              <Badge className="bg-gray-800 text-gray-300 hover:bg-gray-700">{paper.year}</Badge>
              <Badge variant="outline" className="text-emerald-400 border-emerald-900">
                {paper.citations} citations
              </Badge>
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

