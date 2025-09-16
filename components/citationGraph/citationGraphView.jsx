"use client"

import { useState, useEffect, useRef, useCallback, useMemo } from "react"
import { CircularProgress } from "@/components/ui/circular-progress"
import { Button } from "@/components/ui/button"
import { RefreshCw, ZoomIn, ZoomOut, Home, Save, FolderOpen, BookmarkPlus, FileText, ArrowLeft, X, Info, ChevronDown } from "lucide-react"
import CitationForceGraph from "./citationForceGraph"
import PaperDetailsSidebar from "../paperDetails/PaperDetailsSidebar"
import { Dock, DockIcon } from "src/components/magicui/dock"
import { useAuth } from "@/contexts/AuthContext"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import NoteTakingPanel from "../notes/NoteTakingPanel"
import { cn } from "@/lib/utils"

export default function CitationGraphView({ citationId, citationData, savedPaperId = null, zoomLevel = 100, onSelectNode, backButton = null, onClose }) {
  const [data, setData] = useState(null)
  const [rawTreeData, setRawTreeData] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [selectedPaper, setSelectedPaper] = useState(null)
  const [refreshKey, setRefreshKey] = useState(0)
  const containerRef = useRef(null)
  
  // Save/Load functionality state
  const { user } = useAuth()
  const [saveDialogOpen, setSaveDialogOpen] = useState(false)
  const [loadDialogOpen, setLoadDialogOpen] = useState(false)
  const [savedPapers, setSavedPapers] = useState([])
  const [saving, setSaving] = useState(false)
  const [loadingSavedPapers, setLoadingSavedPapers] = useState(false)
  const [saveForm, setSaveForm] = useState({
    name: '',
    description: ''
  })
  
  // Notes functionality state
  const [showNotesPanel, setShowNotesPanel] = useState(false)
  
  // Legend expand state
  const [legendExpanded, setLegendExpanded] = useState(false)
  
  // Paper overview state
  const [paperOverview, setPaperOverview] = useState(null)
  const [overviewLoading, setOverviewLoading] = useState(false)
  const [showDetailedOverview, setShowDetailedOverview] = useState(false)
  const [aiRecommendation, setAiRecommendation] = useState(null)
  const [recommendationLoading, setRecommendationLoading] = useState(false)

  // Memoize process node function to prevent recreation
  const processNode = useCallback((node, isParent = false, index = 0) => {
    if (!node || typeof node !== "object") return null

    const meta = node.metadata || {}
    const actual = { ...meta, ...node }

    // Handle potentially nested relationship object
    const relationshipData = actual.relationship?.relationship || actual.relationship;

    const id = actual.id || `node-${String(index).padStart(2, "0")}`
    const title = actual.title || id || "Untitled Paper"

    console.log(`🔍 DEBUG: Processing node (isParent: ${isParent}):`, {
      id: id,
      title: title,
      authors: actual.authors,
      abstract: actual.abstract ? actual.abstract.substring(0, 50) + "..." : "No abstract",
      year: actual.year,
      url: actual.url,
      hasMetadata: !!meta,
      originalNode: Object.keys(node)
    });

    return {
      id,
      title,
      authors: actual.authors || [],
      abstract: actual.abstract || "No abstract available",
      citations: actual.citations ?? 0,
      year: actual.year || "",
      url: actual.url || "#",
      relationship: isParent ? null : relationshipData || { type: "unknown", description: "Relationship type not specified." },
      context: actual.context || null, // Include context data
      isParent,
      index,
    }
  }, []);

  // Memoize data processing to prevent unnecessary recalculations
  const processData = useCallback((rawInput) => {
    try {
      const tree = rawInput?.tree || rawInput
      const relationships = rawInput?.relationships || {};
      
      console.log("🔍 DEBUG: Processing raw input data:", {
        hasTree: !!tree,
        treeKeys: tree ? Object.keys(tree) : [],
        treeTitle: tree?.title,
        treeAuthors: tree?.authors,
        treeAbstract: tree?.abstract ? tree.abstract.substring(0, 50) + "..." : "No abstract",
        hasChildren: !!tree?.children,
        childrenCount: tree?.children?.length || 0
      });
      
      const parentNode = processNode(tree, true)
      const children = Array.isArray(tree.children) ? tree.children : []

      const childNodes = children.map((c, i) => {
        const nodeWithRelationship = { ...c };
        if (relationships[c.id]) {
          nodeWithRelationship.relationship = relationships[c.id];
        }
        return processNode(nodeWithRelationship, false, i)
      }).filter(Boolean)

      const uniqueNodes = [parentNode, ...childNodes.filter((n) => n.id !== parentNode.id)]

      const links = uniqueNodes
        .filter(node => node.id !== parentNode.id)
        .map((child) => ({
          source: parentNode.id,
          target: child.id,
          type: child.relationship?.type || "unknown",
          description: child.relationship?.description || "No relationship specified",
        }))

      return {
        id: parentNode.id,
        title: parentNode.title,
        year: parentNode.year,
        abstract: parentNode.abstract,
        authors: parentNode.authors,
        citations: parentNode.citations,
        url: parentNode.url,
        nodes: uniqueNodes,
        links,
        children: childNodes,
      }
    } catch (err) {
      console.error("❌ Error processing citation data:", err)
      throw err
    }
  }, [processNode]);

  // Memoize processed data to prevent unnecessary recalculations
  const processedData = useMemo(() => {
    if (!rawTreeData) return null
    try {
      return processData(rawTreeData)
    } catch (err) {
      setError(`Error processing citation data: ${err.message}`)
      return null
    }
  }, [rawTreeData, processData])

  // Generate paper overview based on citation categories and topics
  const generatePaperOverview = useCallback((data) => {
    if (!data || !data.children) return null

    const children = data.children || []
    
    // Count citation categories
    const categoryCounts = {}
    const topics = new Set()
    
    children.forEach(child => {
      const relationship = child.relationship
      if (relationship && relationship.type) {
        const category = relationship.type.toLowerCase()
        categoryCounts[category] = (categoryCounts[category] || 0) + 1
      }
    })
    
    // Extract topics from paper content (abstract, title, etc.)
    const paperContent = [
      data.title || '',
      data.abstract || '',
      // Add any other paper metadata that might contain topic information
    ].join(' ').toLowerCase()
    
    // Enhanced topic keywords with more comprehensive coverage
    const topicKeywords = [
      // AI/ML Core
      'machine learning', 'deep learning', 'neural networks', 'ai', 'artificial intelligence',
      'natural language processing', 'nlp', 'computer vision', 'reinforcement learning',
      'data mining', 'statistics', 'optimization', 'algorithms', 'classification',
      'regression', 'clustering', 'feature extraction', 'dimensionality reduction',
      'supervised learning', 'unsupervised learning', 'semi-supervised learning',
      'transfer learning', 'federated learning', 'adversarial', 'generative models',
      'transformer', 'attention mechanism', 'cnn', 'rnn', 'lstm', 'gan', 'bert',
      'gpt', 'llm', 'large language model', 'multimodal', 'embeddings', 'vector',
      'similarity', 'recommendation', 'search', 'ranking', 'information retrieval',
      'knowledge graph', 'ontology', 'semantic', 'sentiment analysis', 'text mining',
      'image processing', 'object detection', 'segmentation', 'recognition',
      
      // Technology & Systems
      'robotics', 'autonomous', 'planning', 'control', 'navigation', 'manipulation',
      'blockchain', 'cryptocurrency', 'distributed', 'consensus', 'smart contracts',
      'cybersecurity', 'privacy', 'encryption', 'authentication', 'authorization',
      'cloud computing', 'edge computing', 'distributed systems', 'microservices',
      'databases', 'nosql', 'sql', 'data warehouse', 'etl', 'analytics', 'visualization',
      'business intelligence', 'dashboard', 'reporting', 'kpi', 'metrics',
      
      // Legal & Regulatory
      'legal', 'law', 'regulation', 'compliance', 'intellectual property', 'patent',
      'competition', 'antitrust', 'frand', 'standard essential patent', 'sep',
      'telecommunications', '5g', 'iot', 'internet of things', 'wireless', 'mobile',
      
      // Business & Economics
      'economics', 'market', 'business', 'finance', 'investment', 'valuation',
      'pricing', 'monetization', 'revenue', 'profit', 'cost', 'efficiency',
      
      // Healthcare & Life Sciences
      'healthcare', 'medical', 'clinical', 'pharmaceutical', 'drug', 'therapy',
      'biomedical', 'genomics', 'proteomics', 'bioinformatics', 'drug discovery',
      
      // Education & Learning
      'education', 'learning', 'pedagogy', 'curriculum', 'assessment', 'evaluation',
      'e-learning', 'online learning', 'adaptive learning', 'personalized learning',
      
      // Environment & Sustainability
      'environment', 'sustainability', 'climate', 'energy', 'renewable', 'carbon',
      'green technology', 'clean energy', 'carbon footprint', 'environmental impact',
      
      // Social Sciences
      'social', 'society', 'community', 'demographics', 'psychology', 'behavior',
      'social media', 'social networks', 'human behavior', 'user experience',
      
      // Governance & Policy
      'ethics', 'morality', 'governance', 'policy', 'public', 'government',
      'regulatory', 'compliance', 'standards', 'frameworks', 'guidelines',
      
      // Domain-Specific Terms
      'audio', 'sound', 'speech', 'music', 'acoustic', 'audio processing',
      'video', 'multimedia', 'streaming', 'compression', 'encoding',
      'sensor', 'iot', 'wearable', 'mobile', 'ubiquitous', 'pervasive',
      'quantum', 'quantum computing', 'quantum machine learning', 'quantum algorithms',
      'bioinformatics', 'computational biology', 'systems biology', 'synthetic biology'
    ]
    
    // Extract topics from paper content
    topicKeywords.forEach(keyword => {
      if (paperContent.includes(keyword)) {
        topics.add(keyword)
      }
    })
    
    // Also extract topics from citation descriptions for additional context
    children.forEach(child => {
      const relationship = child.relationship
      if (relationship && relationship.description) {
        const description = relationship.description.toLowerCase()
        topicKeywords.forEach(keyword => {
          if (description.includes(keyword)) {
            topics.add(keyword)
          }
        })
      }
    })
    
    // Determine paper type based on category distribution
    const totalCitations = children.length
    const backgroundCount = categoryCounts.background || 0
    const methodologyCount = categoryCounts.methodology || 0
    const applicationCount = categoryCounts.application || 0
    const critiqueCount = categoryCounts.critique || 0
    const comparisonCount = categoryCounts.comparison || 0
    
    let paperType = 'General'
    let paperFocus = []
    
    if (methodologyCount / totalCitations > 0.4) {
      paperType = 'Methodology-heavy'
      paperFocus.push('methodology')
    }
    if (backgroundCount / totalCitations > 0.3) {
      paperType = 'Background-heavy'
      paperFocus.push('background')
    }
    if (applicationCount / totalCitations > 0.3) {
      paperType = 'Application-heavy'
      paperFocus.push('application')
    }
    if (critiqueCount / totalCitations > 0.3) {
      paperType = 'Critique-heavy'
      paperFocus.push('critique')
    }
    if (comparisonCount / totalCitations > 0.3) {
      paperType = 'Comparison-heavy'
      paperFocus.push('comparison')
    }
    
    // If multiple focuses, create combined description
    if (paperFocus.length > 1) {
      paperType = `${paperFocus.join(' + ')}-heavy`
    }
    
    return {
      paperType,
      categoryCounts,
      totalCitations,
      topics: Array.from(topics).slice(0, 12), // Top 12 topics from paper content
      focusAreas: paperFocus
    }
  }, [])

  // Generate AI-powered paper recommendation using Gemini
  const generateSpecificRecommendation = useCallback(async (overview, data) => {
    if (!overview || !data) return "Unable to generate recommendation."

    try {
      // Prepare paper content for AI analysis
      const paperContent = {
        title: data.title || '',
        abstract: data.abstract || '',
        topics: overview.topics.slice(0, 8),
        focusAreas: overview.focusAreas,
        citationCount: overview.totalCitations,
        categories: overview.categoryCounts
      }

      // Call Gemini API for intelligent recommendation
      const response = await fetch('/api/generate-paper-recommendation', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(paperContent)
      })

      if (!response.ok) {
        throw new Error('Failed to generate AI recommendation')
      }

      const result = await response.json()
      return {
        recommendation: <span dangerouslySetInnerHTML={{ __html: result.recommendation }} />,
        conclusion: result.conclusion ? <span dangerouslySetInnerHTML={{ __html: result.conclusion }} /> : null
      }
    } catch (error) {
      console.error('Error generating AI recommendation:', error)
      // Fallback to simple recommendation
      return `This paper covers <span class="text-[#7AB627] font-medium">${overview.topics.slice(0, 2).join(' and ')}</span> with a focus on <span class="text-[#7AB627] font-medium">${overview.focusAreas[0] || 'research'}</span>. If you're interested in <span class="text-[#7AB627] font-medium">${overview.topics.slice(0, 3).join(', ')}</span>, this paper offers valuable insights.`
    }
  }, [])

  // Generate AI recommendation
  const generateAiRecommendation = useCallback(async (overview, data) => {
    if (!overview || !data) return

    setRecommendationLoading(true)
    try {
      const result = await generateSpecificRecommendation(overview, data)
      if (typeof result === 'object' && result.recommendation) {
        setAiRecommendation(result.recommendation)
      } else {
        // Fallback case
        setAiRecommendation(result)
      }
    } catch (error) {
      console.error('Error generating AI recommendation:', error)
      setAiRecommendation(null)
    } finally {
      setRecommendationLoading(false)
    }
  }, [generateSpecificRecommendation])

  // Update data when processed data changes
  useEffect(() => {
    if (processedData) {
      setData(processedData)
      setSelectedPaper(processedData.nodes[0]) // Select parent node
      setLoading(false)
      
      // Generate paper overview
      const overview = generatePaperOverview(processedData)
      setPaperOverview(overview)
      
      // Generate AI recommendation
      if (overview && processedData) {
        generateAiRecommendation(overview, processedData)
      }
    }
  }, [processedData, generatePaperOverview, generateAiRecommendation])

  const fetchData = useCallback(async (forceRefresh = false) => {
    if (!citationId) return
    setLoading(true)
    setError(null)
    try {
      const url = forceRefresh
        ? `/api/citations/semantic?id=${citationId}&refresh=true`
        : `/api/citations/semantic?id=${citationId}`

      const res = await fetch(url)
      if (!res.ok) throw new Error(await res.text())
      const raw = await res.json()
      if (!raw.tree && !raw.title && !raw.id) throw new Error("Invalid response from API")
      setRawTreeData(raw)
    } catch (err) {
      setError(`Failed to load citation data: ${err.message}`)
      setLoading(false)
    }
  }, [citationId]);

  // Reset state when citation ID changes
  useEffect(() => {
    if (!citationId) return
    console.log("🔁 Citation ID changed:", citationId)
    setData(null)
    setRawTreeData(null)
    setError(null)
    setSelectedPaper(null)
    setRefreshKey((prev) => prev + 1)
  }, [citationId])

  // Process injected citation data
  useEffect(() => {
    if (citationData) {
      console.log("📥 Processing injected citationData...", citationData)
      setRawTreeData(citationData)
    }
  }, [citationData, refreshKey])

  // Fetch data when needed
  useEffect(() => {
    if (!citationId || citationData) return
    fetchData()
  }, [citationId, citationData, refreshKey, fetchData])

  const handleNodeClick = useCallback((node) => {
    if (!node || !node.id) {
      console.error("Invalid node data received in handleNodeClick:", node)
      return
    }
    const nodeData = data?.nodes.find((n) => n.id === node.id);
    const selectedNode = nodeData || node
    setSelectedPaper(selectedNode);
    if (onSelectNode) onSelectNode(selectedNode);
  }, [data, onSelectNode])

  const handleRefresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`/api/citations/semantic?id=${citationId}&refresh=true`);
      if (!response.ok) {
        throw new Error(`API Error: ${response.status} ${await response.text()}`);
      }
      const newData = await response.json();

      if (newData) {
        setRawTreeData(newData);
        setRefreshKey((prev) => prev + 1);
      } else {
        setError("No citation data available after refresh.");
      }
    } catch (err) {
      console.error("Failed to refresh citation data:", err);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [citationId]);

  const closeSidebar = useCallback(() => {
    setSelectedPaper(null)
  }, [])

  // Save/Load functionality
  const loadSavedPapers = useCallback(async () => {
    if (!user) return;
    
    setLoadingSavedPapers(true);
    try {
      const response = await fetch('/api/saved-papers');
      if (!response.ok) {
        throw new Error('Failed to fetch saved papers');
      }
      const result = await response.json();
      setSavedPapers(result.papers || []);
    } catch (err) {
      console.error('Error loading saved papers:', err);
      setError('Failed to load saved papers');
    } finally {
      setLoadingSavedPapers(false);
    }
  }, [user]);

  const handleSavePaper = useCallback(async () => {
    if (!user) {
      setError('Authentication required to save papers');
      return;
    }

    if (!data || !rawTreeData) {
      setError('No citation data to save');
      return;
    }

    if (!saveForm.name.trim()) {
      setError('Please enter a name for the saved paper');
      return;
    }

    setSaving(true);
    try {
      const response = await fetch('/api/saved-papers', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: saveForm.name.trim(),
          description: saveForm.description.trim() || null,
          citation_tree: rawTreeData,
          root_paper_id: citationId
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Failed to save paper');
      }

      const result = await response.json();
      console.log('✅ Paper saved successfully:', result);
      
      setSaveDialogOpen(false);
      setSaveForm({ name: '', description: '' });
      await loadSavedPapers();
      setError(null);
    } catch (err) {
      console.error('Error saving paper:', err);
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }, [user, data, rawTreeData, saveForm, citationId, loadSavedPapers]);

  const handleLoadPaper = useCallback(async (savedPaper) => {
    try {
      if (savedPaper.citation_tree) {
        console.log('📥 Loading saved paper:', savedPaper.name);
        setRawTreeData(savedPaper.citation_tree);
        setLoadDialogOpen(false);
        setRefreshKey((prev) => prev + 1);
      }
    } catch (err) {
      console.error('Error loading saved paper:', err);
      setError('Failed to load saved paper');
    }
  }, []);

  const handleDeleteSavedPaper = useCallback(async (paperId) => {
    if (!user) return;

    try {
      const response = await fetch(`/api/saved-papers?id=${paperId}`, {
        method: 'DELETE',
      });

      if (!response.ok) {
        throw new Error('Failed to delete paper');
      }

      await loadSavedPapers();
    } catch (err) {
      console.error('Error deleting saved paper:', err);
      setError('Failed to delete saved paper');
    }
  }, [user, loadSavedPapers]);

  // Load saved papers when component mounts or user changes
  useEffect(() => {
    if (user) {
      loadSavedPapers();
    }
  }, [user, loadSavedPapers]);

  // Auto-populate save form with current paper title
  useEffect(() => {
    if (data?.title && saveDialogOpen) {
      setSaveForm(prev => ({
        ...prev,
        name: prev.name || `${data.title}`,
      }));
    }
  }, [data?.title, saveDialogOpen]);

  return (
    <div 
      className={cn(
        "relative w-full h-screen bg-[#1e1e1e] transition-all duration-300",
        showNotesPanel && "pl-96",
        selectedPaper && "pr-96"
      )}
      ref={containerRef}
    >
      <style jsx>{`
        @keyframes fadeInUp {
          from {
            opacity: 0;
            transform: translateY(20px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
      `}</style>
      {/* Back Button */}
      {backButton && backButton.show && !showNotesPanel && (
        <div className="absolute top-4 left-4 z-50">
          <Button
            variant="ghost"
            size="sm"
            onClick={backButton.onClick}
            className="text-white/90 hover:text-white hover:bg-[#2A2A2A]/80 transition-all duration-200 rounded-lg px-4 py-2 border border-transparent"
          >
            <ArrowLeft className="w-4 h-4 mr-2" />
            {backButton.text}
          </Button>
        </div>
      )}
      
      {/* Title with Beta Info Icon */}
      <div className={cn(
        "absolute top-4 z-20 transition-all duration-300",
        showNotesPanel ? "left-[460px]" : (backButton && backButton.show ? "left-20" : "left-16")
      )}>
        <div className="flex items-center">
          <div className="bg-[#2a2a2a] rounded-lg px-4 py-2 text-white font-medium shadow-lg">
            {data?.title || "Untitled"}
          </div>
          <div className="ml-3">
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Info className="w-4 h-4 text-amber-400 hover:text-amber-300 transition-colors cursor-help" />
                </TooltipTrigger>
                <TooltipContent side="right" className="bg-[#2a2a2a] border-[#404040] text-white max-w-xs">
                  <div className="text-sm text-white/80">
                    <span className="font-medium text-amber-400">Cicadus is in Beta</span> - Results may vary from actual paper content
                  </div>
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          </div>
        </div>
      </div>

      {/* Paper Overview */}
      {paperOverview && (
        <div className={cn(
          "absolute top-16 z-20 transition-all duration-300 max-w-2xl",
          showNotesPanel ? "left-[460px]" : (backButton && backButton.show ? "left-20" : "left-16")
        )}>
          <div className="bg-[#2a2a2a] rounded-lg px-4 py-3 text-white shadow-lg border border-[#404040]">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <div className="w-2 h-2 bg-[#7AB627] rounded-full"></div>
                <span className="text-sm font-medium text-[#7AB627]">Paper Overview</span>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setShowDetailedOverview(!showDetailedOverview)}
                className="text-white/60 hover:text-white hover:bg-[#404040] p-1 h-6 w-6 transition-all duration-200 ease-in-out transform hover:scale-110"
              >
                <span className="transition-transform duration-200 ease-in-out">
                  {showDetailedOverview ? '−' : '+'}
                </span>
              </Button>
            </div>
            
            {/* Paper Type */}
            <div className="mb-3 transition-all duration-300 ease-in-out">
              <span className="text-sm text-white/80 transition-opacity duration-300">This is a </span>
              <span className="text-sm font-semibold text-[#7AB627] transition-all duration-300 ease-in-out">{paperOverview.paperType}</span>
              <span className="text-sm text-white/80 transition-opacity duration-300"> paper with {paperOverview.totalCitations} Callouts </span>
            </div>
            
            {/* Detailed Overview */}
            <div className={cn(
              "overflow-hidden transition-all duration-300 ease-in-out",
              showDetailedOverview ? "max-h-[800px] opacity-100" : "max-h-0 opacity-0"
            )}>
              <div className="mt-3 pt-3 border-t border-[#404040]">
                {/* Key Topics */}
                {paperOverview.topics.length > 0 && (
                  <div className="mb-3 transition-all duration-500 ease-out">
                    <div className="text-xs text-white/60 mb-1 transition-opacity duration-300">Key Topics:</div>
                    <div className="flex flex-wrap gap-1">
                      {paperOverview.topics.map((topic, index) => (
                        <span 
                          key={index}
                          className="px-2 py-1 bg-[#404040] rounded text-xs text-white/90 hover:bg-[#505050] transition-all duration-200 ease-in-out cursor-default transform hover:scale-105"
                          title={topic}
                          style={{
                            animationDelay: `${index * 50}ms`,
                            animation: showDetailedOverview ? 'fadeInUp 0.4s ease-out forwards' : 'none'
                          }}
                        >
                          {topic}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
                
                {/* Category Breakdown */}
                <div className="mb-3 transition-all duration-500 ease-out">
                  <div className="text-xs text-white/60 mb-1 transition-opacity duration-300">Citation Categories:</div>
                  <div className="flex flex-wrap gap-2">
                    {Object.entries(paperOverview.categoryCounts).map(([category, count], index) => (
                      <div 
                        key={category} 
                        className="flex items-center gap-1 transition-all duration-300 ease-in-out transform hover:scale-105"
                        style={{
                          animationDelay: `${(index + paperOverview.topics.length) * 50}ms`,
                          animation: showDetailedOverview ? 'fadeInUp 0.4s ease-out forwards' : 'none'
                        }}
                      >
                        <div className={cn(
                          "w-2 h-2 rounded-full transition-all duration-200",
                          category === 'background' && "bg-blue-400",
                          category === 'methodology' && "bg-green-400",
                          category === 'application' && "bg-purple-400",
                          category === 'critique' && "bg-red-400",
                          category === 'comparison' && "bg-yellow-400",
                          !['background', 'methodology', 'application', 'critique', 'comparison'].includes(category) && "bg-gray-400"
                        )}></div>
                        <span className="text-white/80 capitalize text-xs">{category}: {count}</span>
                      </div>
                    ))}
                  </div>
                </div>
                
                {/* Enhanced Paper Recommendation */}
                <div 
                  className="mt-3 p-3 bg-[#000]/10 border border-[#7AB627]/30 rounded transition-all duration-500 ease-out transform hover:scale-[1.02]"
                  style={{
                    animationDelay: `${(Object.keys(paperOverview.categoryCounts).length + paperOverview.topics.length) * 50}ms`,
                    animation: showDetailedOverview ? 'fadeInUp 0.4s ease-out forwards' : 'none'
                  }}
                >
                  <div className="text-xs text-[#7AB627] font-medium mb-2 transition-opacity duration-300">Paper Recommendation:</div>
                  <div className="text-xs text-white/80 transition-all duration-300">
                    {recommendationLoading ? (
                      <div className="flex items-center gap-2">
                        <div className="w-3 h-3 border border-[#7AB627] border-t-transparent rounded-full animate-spin"></div>
                        <span className="transition-opacity duration-300">Generating AI recommendation...</span>
                      </div>
                    ) : aiRecommendation ? (
                      <div className="transition-all duration-300 ease-in-out">
                        {aiRecommendation}
                      </div>
                    ) : (
                      <span className="text-white/60 transition-opacity duration-300">Unable to generate recommendation</span>
                    )}
                  </div>
                  
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Controls */}
      <div className="absolute top-4 right-4 z-20 flex items-center gap-2">
        <div className="bg-[#2a2a2a] rounded-lg flex items-center shadow-lg">
          <Button 
            variant="ghost"
            size="sm"
            onClick={handleRefresh} 
            className="p-2 text-white hover:bg-[#404040] rounded-lg transition-colors"
          >
            <RefreshCw className="h-5 w-5" />
          </Button>
        </div>
        
        {/* Minimize/Close Button */}
        {onClose && (
          <div className="bg-[#2a2a2a] rounded-lg flex items-center shadow-lg">
            <Button 
              variant="ghost"
              size="sm"
              onClick={onClose} 
              className="p-2 text-white hover:bg-[#404040] rounded-lg transition-colors"
            >
              <X className="h-5 w-5" />
            </Button>
          </div>
        )}
      </div>

      {/* Relationship Legend */}
      {data && data.children && data.children.length > 0 && (
        <div className="absolute bottom-24 right-4 z-20">
          <div className="bg-[#2a2a2a]/95 backdrop-blur-sm rounded-lg px-4 py-3 shadow-lg border border-[#404040]/50 min-w-[200px]">
            <div 
              className="flex items-center justify-between cursor-pointer hover:bg-[#404040]/30 rounded px-2 py-1 -mx-2 -my-1 transition-colors"
              onClick={() => setLegendExpanded(!legendExpanded)}
            >
              <div className="text-xs text-white/60 font-medium">Relationship Types</div>
              <ChevronDown 
                className={`w-4 h-4 text-white/60 transition-transform duration-200 ${
                  legendExpanded ? 'rotate-180' : ''
                }`} 
              />
            </div>
            <div className={`overflow-hidden transition-all duration-300 ease-in-out ${
              legendExpanded ? 'max-h-64 opacity-100 mt-3' : 'max-h-0 opacity-0'
            }`}>
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <div className="w-3 h-3 rounded-full bg-blue-400 border border-white/20"></div>
                  <span className="text-xs text-white/80">Background</span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="w-3 h-3 rounded-full bg-purple-400 border border-white/20"></div>
                  <span className="text-xs text-white/80">Methodology</span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="w-3 h-3 rounded-full bg-lime-400 border border-white/20"></div>
                  <span className="text-xs text-white/80">Application</span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="w-3 h-3 rounded-full bg-amber-400 border border-white/20"></div>
                  <span className="text-xs text-white/80">Comparison</span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="w-3 h-3 rounded-full bg-red-400 border border-white/20"></div>
                  <span className="text-xs text-white/80">Critique</span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="w-3 h-3 rounded-full bg-emerald-400 border border-white/20"></div>
                  <span className="text-xs text-white/80">Builds Upon</span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="w-3 h-3 rounded-full bg-gray-400 border border-white/20"></div>
                  <span className="text-xs text-white/80">Unknown</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="relative w-full h-full z-10">
        {loading ? (
          <div className="flex w-full h-full items-center justify-center">
            <CircularProgress className="w-8 h-8 text-white" />
            <span className="ml-2 text-white/70">Loading citation data...</span>
          </div>
        ) : error ? (
          <div className="flex w-full h-full items-center justify-center flex-col">
            <div className="text-red-500 mb-4 text-center max-w-md">
              {error}
              {error.includes('quota') || error.includes('QUOTA') ? (
                <div className="mt-2 text-yellow-400 text-sm">
                  <p>⚠️ AI analysis quota exceeded for today.</p>
                  <p>Basic relationship detection will be used as fallback.</p>
                  <p>Full AI analysis will resume tomorrow.</p>
                </div>
              ) : null}
            </div>
            <Button
              onClick={() => fetchData(true)}
              variant="outline"
              size="sm"
              className="border-white text-white hover:bg-white/10"
            >
              <RefreshCw className="mr-2 h-4 w-4" /> Retry
            </Button>
          </div>
        ) : data ? (
          <CitationForceGraph
            key={`graph-view-${refreshKey}`}
            data={data}
            onNodeClick={handleNodeClick}
            zoomLevel={showDetailedOverview ? Math.max(zoomLevel * 0.7, 50) : zoomLevel}
          />
        ) : (
          <div className="flex w-full h-full items-center justify-center text-white/70">No citation data available</div>
        )}
      </div>

      {/* Bottom Dock */}
      <div className="absolute bottom-8 left-1/2 -translate-x-1/2 z-30">
        <Dock>
          <DockIcon onClick={handleRefresh}><RefreshCw className="w-5 h-5 text-white/80" /></DockIcon>
          {user && data && (
            <DockIcon onClick={() => setSaveDialogOpen(true)}><Save className="w-5 h-5 text-white/80" /></DockIcon>
          )}
          {user && (
            <DockIcon onClick={() => {setLoadDialogOpen(true); loadSavedPapers();}}><FolderOpen className="w-5 h-5 text-white/80" /></DockIcon>
          )}
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <DockIcon onClick={() => setShowNotesPanel(!showNotesPanel)}>
                  <FileText className="w-5 h-5 text-white/80" />
                </DockIcon>
              </TooltipTrigger>
              <TooltipContent>
                <p>{showNotesPanel ? 'Hide Notes' : 'Show Notes'}</p>
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        </Dock>
      </div>

      {/* Paper details sidebar */}
      {selectedPaper && (
        <PaperDetailsSidebar 
          paper={selectedPaper}
          onClose={closeSidebar} 
        />
      )}

      {/* Notes Panel */}
      {showNotesPanel && (
        <div className="fixed left-0 top-0 h-full w-96 bg-[#1a1a1a] border-r border-gray-800 shadow-xl z-40">
          <NoteTakingPanel
            paperId={selectedPaper?.id || data?.id}
            savedPaperId={savedPaperId}
            showAllNotes={true}
            onNoteCreated={(note) => {
              console.log('Note created for paper:', note);
            }}
            className="h-full"
            onClose={() => setShowNotesPanel(false)}
            isResearchNote={true}
          />
        </div>
      )}

      {/* Save Dialog */}
      <Dialog open={saveDialogOpen} onOpenChange={setSaveDialogOpen}>
        <DialogContent className="sm:max-w-[425px] bg-[#2a2a2a] border-[#404040]">
          <DialogHeader>
            <DialogTitle className="text-white">Save Citation Tree</DialogTitle>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="grid gap-2">
              <Label htmlFor="name" className="text-white">Name</Label>
              <Input
                id="name"
                value={saveForm.name}
                onChange={(e) => setSaveForm(prev => ({ ...prev, name: e.target.value }))}
                placeholder="Enter a name for this citation tree"
                className="bg-[#1e1e1e] border-[#404040] text-white"
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="description" className="text-white">Description (optional)</Label>
              <Textarea
                id="description"
                value={saveForm.description}
                onChange={(e) => setSaveForm(prev => ({ ...prev, description: e.target.value }))}
                placeholder="Add a description..."
                className="bg-[#1e1e1e] border-[#404040] text-white"
                rows={3}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button 
              variant="outline" 
              onClick={() => setSaveDialogOpen(false)}
              className="border-[#404040] text-white hover:bg-[#404040]"
            >
              Cancel
            </Button>
            <Button 
              onClick={handleSavePaper}
              disabled={saving || !saveForm.name.trim()}
              className="bg-[#7AB627] hover:bg-[#6BA622] text-white"
            >
              {saving ? <CircularProgress className="w-4 h-4 mr-2" /> : <BookmarkPlus className="w-4 h-4 mr-2" />}
              {saving ? 'Saving...' : 'Save'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Load Dialog */}
      <Dialog open={loadDialogOpen} onOpenChange={setLoadDialogOpen}>
        <DialogContent className="sm:max-w-[600px] bg-[#2a2a2a] border-[#404040]">
          <DialogHeader>
            <DialogTitle className="text-white">Load Saved Citation Tree</DialogTitle>
          </DialogHeader>
          <div className="max-h-[400px] overflow-y-auto">
            {loadingSavedPapers ? (
              <div className="flex items-center justify-center py-8">
                <CircularProgress className="w-6 h-6" />
                <span className="ml-2 text-white/70">Loading saved papers...</span>
              </div>
            ) : savedPapers.length === 0 ? (
              <div className="text-center py-8 text-white/70">
                No saved papers found. Save a citation tree to see it here.
              </div>
            ) : (
              <div className="grid gap-3">
                {savedPapers.map((paper) => (
                  <Card key={paper.id} className="bg-[#1e1e1e] border-[#404040] hover:bg-[#333333] transition-colors">
                    <CardHeader className="pb-2">
                      <div className="flex items-start justify-between">
                        <div className="flex-1">
                          <CardTitle className="text-white text-sm font-medium">{paper.name}</CardTitle>
                          {paper.description && (
                            <CardDescription className="text-white/60 text-xs mt-1">
                              {paper.description}
                            </CardDescription>
                          )}
                        </div>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleDeleteSavedPaper(paper.id)}
                          className="ml-2 text-red-400 border-red-400/30 hover:bg-red-400/10 hover:border-red-400"
                        >
                          Delete
                        </Button>
                      </div>
                    </CardHeader>
                    <CardContent className="pt-0">
                      <div className="flex items-center justify-between text-xs text-white/60">
                        <span>Saved: {new Date(paper.created_at).toLocaleDateString()}</span>
                        <Button
                          size="sm"
                          onClick={() => handleLoadPaper(paper)}
                          className="bg-[#7AB627] hover:bg-[#6BA622] text-white"
                        >
                          Load
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
