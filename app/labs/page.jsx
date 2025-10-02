'use client';

import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Plus, ExternalLink, RefreshCw, BookOpen } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import DomainVerificationGate from '@/components/DomainVerificationGate';

export default function LabsPage() {
  const { user } = useAuth();
  const [labs, setLabs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState({});
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    department: '',
    website: '',
    orcidPrimary: '',
    description: ''
  });

  useEffect(() => {
    if (user) {
      fetchLabs();
    }
  }, [user]);

  const fetchLabs = async () => {
    try {
      const response = await fetch(`/api/labs?userId=${user.id}`);
      const data = await response.json();
      if (response.ok) {
        setLabs(data.labs || []);
      } else {
        console.error('Error fetching labs:', data.error);
      }
    } catch (error) {
      console.error('Error fetching labs:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleCreateLab = async (e) => {
    e.preventDefault();
    try {
      const response = await fetch('/api/labs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: user.id,
          ...formData
        })
      });

      const data = await response.json();
      if (response.ok) {
        setLabs([data.lab, ...labs]);
        setShowCreateForm(false);
        setFormData({
          name: '',
          department: '',
          website: '',
          orcidPrimary: '',
          description: ''
        });
      } else {
        console.error('Error creating lab:', data.error);
      }
    } catch (error) {
      console.error('Error creating lab:', error);
    }
  };

  const handleSyncPublications = async (labId, orcid) => {
    if (!orcid) {
      alert('Please add an ORCID to sync publications');
      return;
    }

    setSyncing(prev => ({ ...prev, [labId]: true }));
    try {
      const response = await fetch('/api/orcid-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orcid, labId })
      });

      const data = await response.json();
      if (response.ok) {
        alert(`Synced ${data.result.inserted} new publications, updated ${data.result.updated} existing`);
        fetchLabs(); // Refresh to show new data
      } else {
        console.error('Error syncing publications:', data.error);
        alert('Error syncing publications: ' + data.error);
      }
    } catch (error) {
      console.error('Error syncing publications:', error);
      alert('Error syncing publications');
    } finally {
      setSyncing(prev => ({ ...prev, [labId]: false }));
    }
  };

  if (loading) {
    return <div className="p-6">Loading labs...</div>;
  }

  return (
    <DomainVerificationGate>
      <div className="p-6 max-w-6xl mx-auto">
        <div className="flex justify-between items-center mb-6">
          <div>
            <h1 className="text-3xl font-bold">My Labs</h1>
            <p className="text-muted-foreground">Manage your research labs and sync publications</p>
          </div>
          <Button onClick={() => setShowCreateForm(true)}>
            <Plus className="w-4 h-4 mr-2" />
            Create Lab
          </Button>
        </div>

      {showCreateForm && (
        <Card className="mb-6">
          <CardHeader>
            <CardTitle>Create New Lab</CardTitle>
            <CardDescription>Add a new research lab to your profile</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreateLab} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="name">Lab Name *</Label>
                  <Input
                    id="name"
                    value={formData.name}
                    onChange={(e) => setFormData(prev => ({ ...prev, name: e.target.value }))}
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="department">Department</Label>
                  <Input
                    id="department"
                    value={formData.department}
                    onChange={(e) => setFormData(prev => ({ ...prev, department: e.target.value }))}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="website">Website</Label>
                  <Input
                    id="website"
                    type="url"
                    value={formData.website}
                    onChange={(e) => setFormData(prev => ({ ...prev, website: e.target.value }))}
                    placeholder="https://..."
                  />
                </div>
                <div>
                  <Label htmlFor="orcidPrimary">Primary ORCID</Label>
                  <Input
                    id="orcidPrimary"
                    value={formData.orcidPrimary}
                    onChange={(e) => setFormData(prev => ({ ...prev, orcidPrimary: e.target.value }))}
                    placeholder="0000-0000-0000-0000"
                  />
                </div>
              </div>
              <div>
                <Label htmlFor="description">Description</Label>
                <Textarea
                  id="description"
                  value={formData.description}
                  onChange={(e) => setFormData(prev => ({ ...prev, description: e.target.value }))}
                  rows={3}
                />
              </div>
              <div className="flex gap-2">
                <Button type="submit">Create Lab</Button>
                <Button type="button" variant="outline" onClick={() => setShowCreateForm(false)}>
                  Cancel
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {labs.length === 0 ? (
        <Card>
          <CardContent className="p-6 text-center">
            <BookOpen className="w-12 h-12 mx-auto mb-4 text-muted-foreground" />
            <h3 className="text-lg font-semibold mb-2">No labs yet</h3>
            <p className="text-muted-foreground mb-4">
              Create your first lab to start syncing publications and posting micro-tasks
            </p>
            <Button onClick={() => setShowCreateForm(true)}>
              <Plus className="w-4 h-4 mr-2" />
              Create Lab
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-6">
          {labs.map((lab) => (
            <Card key={lab.id}>
              <CardHeader>
                <div className="flex justify-between items-start">
                  <div>
                    <CardTitle className="flex items-center gap-2">
                      {lab.name}
                      {lab.website && (
                        <a
                          href={lab.website}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-blue-600 hover:text-blue-800"
                        >
                          <ExternalLink className="w-4 h-4" />
                        </a>
                      )}
                    </CardTitle>
                    <CardDescription>
                      {lab.department} • ORCID: {lab.orcid_primary || 'Not set'}
                    </CardDescription>
                  </div>
                  <Button
                    onClick={() => handleSyncPublications(lab.id, lab.orcid_primary)}
                    disabled={syncing[lab.id] || !lab.orcid_primary}
                    size="sm"
                  >
                    {syncing[lab.id] ? (
                      <RefreshCw className="w-4 h-4 mr-2 animate-spin" />
                    ) : (
                      <RefreshCw className="w-4 h-4 mr-2" />
                    )}
                    Sync Publications
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                <Tabs defaultValue="overview" className="w-full">
                  <TabsList>
                    <TabsTrigger value="overview">Overview</TabsTrigger>
                    <TabsTrigger value="topics">Research Topics</TabsTrigger>
                    <TabsTrigger value="publications">Publications</TabsTrigger>
                  </TabsList>
                  
                  <TabsContent value="overview" className="mt-4">
                    <p className="text-sm text-muted-foreground">
                      {lab.description || 'No description provided'}
                    </p>
                  </TabsContent>
                  
                  <TabsContent value="topics" className="mt-4">
                    <div className="flex flex-wrap gap-2">
                      {lab.lab_topics?.map((topic) => (
                        <Badge key={topic.topic_id} variant="secondary">
                          {topic.taxonomy_topics?.name} (confidence: {topic.confidence})
                        </Badge>
                      )) || <p className="text-sm text-muted-foreground">No topics identified yet</p>}
                    </div>
                  </TabsContent>
                  
                  <TabsContent value="publications" className="mt-4">
                    <div className="space-y-2">
                      {lab.lab_publications?.slice(0, 5).map((pub) => (
                        <div key={pub.id} className="p-3 border rounded-lg">
                          <h4 className="font-medium text-sm">{pub.title}</h4>
                          <p className="text-xs text-muted-foreground">
                            {pub.year} • {pub.doi && (
                              <a
                                href={`https://doi.org/${pub.doi}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-blue-600 hover:underline"
                              >
                                View Paper
                              </a>
                            )}
                          </p>
                        </div>
                      )) || <p className="text-sm text-muted-foreground">No publications synced yet</p>}
                      {lab.lab_publications?.length > 5 && (
                        <p className="text-sm text-muted-foreground">
                          ... and {lab.lab_publications.length - 5} more publications
                        </p>
                      )}
                    </div>
                  </TabsContent>
                </Tabs>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
      </div>
    </DomainVerificationGate>
  );
}
