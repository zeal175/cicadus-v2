'use client';

import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Clock, DollarSign, MapPin, Users, ExternalLink, Mail, Copy, Check } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import Link from 'next/link';

export default function TaskDetailPage({ params }) {
  const { user } = useAuth();
  const [task, setTask] = useState(null);
  const [loading, setLoading] = useState(true);
  const [applying, setApplying] = useState(false);
  const [coldEmailTemplate, setColdEmailTemplate] = useState('');
  const [emailCopied, setEmailCopied] = useState(false);

  useEffect(() => {
    if (user && params.id) {
      fetchTask();
    }
  }, [user, params.id]);

  const fetchTask = async () => {
    try {
      const response = await fetch(`/api/micro-tasks/${params.id}?userId=${user.id}`);
      const data = await response.json();
      if (response.ok) {
        setTask(data.task);
      } else {
        console.error('Error fetching task:', data.error);
      }
    } catch (error) {
      console.error('Error fetching task:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleApply = async () => {
    setApplying(true);
    try {
      const response = await fetch('/api/applications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: user.id,
          taskId: params.id,
          coldEmailTemplate: coldEmailTemplate || null
        })
      });

      const data = await response.json();
      if (response.ok) {
        alert('Application submitted successfully!');
        fetchTask(); // Refresh to show updated application status
      } else {
        console.error('Error applying:', data.error);
        alert('Error applying: ' + data.error);
      }
    } catch (error) {
      console.error('Error applying:', error);
      alert('Error applying to task');
    } finally {
      setApplying(false);
    }
  };

  const generateColdEmail = async () => {
    try {
      const response = await fetch('/api/cold-email-template', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ taskId: params.id })
      });

      const data = await response.json();
      if (response.ok) {
        setColdEmailTemplate(data.template);
      } else {
        console.error('Error generating email template:', data.error);
      }
    } catch (error) {
      console.error('Error generating email template:', error);
    }
  };

  const copyEmailToClipboard = async () => {
    try {
      await navigator.clipboard.writeText(coldEmailTemplate);
      setEmailCopied(true);
      setTimeout(() => setEmailCopied(false), 2000);
    } catch (error) {
      console.error('Error copying to clipboard:', error);
    }
  };

  if (loading) {
    return <div className="p-6">Loading task details...</div>;
  }

  if (!task) {
    return (
      <div className="p-6">
        <Card>
          <CardContent className="p-6 text-center">
            <p className="text-muted-foreground">Task not found</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const hasApplied = task.applications?.some(app => app.applicant_user_id === user.id);
  const isOwner = task.labs?.owner_user_id === user.id;

  return (
    <div className="p-6 max-w-4xl mx-auto">
      <div className="mb-6">
        <div className="flex items-start justify-between mb-4">
          <div>
            <h1 className="text-3xl font-bold mb-2">{task.title}</h1>
            <div className="flex items-center gap-4 text-muted-foreground">
              <div className="flex items-center gap-1">
                <MapPin className="w-4 h-4" />
                {task.labs?.name}
              </div>
              <div className="flex items-center gap-1">
                <Users className="w-4 h-4" />
                {task.labs?.department}
              </div>
              {task.labs?.website && (
                <a
                  href={task.labs.website}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-1 text-blue-600 hover:text-blue-800"
                >
                  <ExternalLink className="w-4 h-4" />
                  Lab Website
                </a>
              )}
            </div>
          </div>
          <div className="flex gap-2">
            {task.is_paid && (
              <Badge variant="secondary" className="bg-green-100 text-green-800">
                <DollarSign className="w-3 h-3 mr-1" />
                Paid
              </Badge>
            )}
            <Badge variant="outline">
              <Clock className="w-3 h-3 mr-1" />
              {task.duration_hours}h
            </Badge>
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Tabs defaultValue="description" className="w-full">
            <TabsList>
              <TabsTrigger value="description">Description</TabsTrigger>
              <TabsTrigger value="requirements">Requirements</TabsTrigger>
              <TabsTrigger value="applications">
                Applications ({task.applications?.length || 0})
              </TabsTrigger>
            </TabsList>

            <TabsContent value="description" className="mt-4">
              <Card>
                <CardContent className="p-6">
                  <div className="prose max-w-none">
                    <p className="whitespace-pre-wrap">{task.description}</p>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="requirements" className="mt-4">
              <Card>
                <CardContent className="p-6">
                  <div className="space-y-4">
                    <div>
                      <h3 className="font-semibold mb-2">Research Topics</h3>
                      <div className="flex flex-wrap gap-2">
                        {task.topics?.map((topic) => (
                          <Badge key={topic.id} variant="secondary">
                            {topic.name}
                          </Badge>
                        )) || <p className="text-muted-foreground">No specific topics required</p>}
                      </div>
                    </div>
                    
                    <div>
                      <h3 className="font-semibold mb-2">Required Skills</h3>
                      <div className="flex flex-wrap gap-2">
                        {task.skills?.map((skill) => (
                          <Badge key={skill.id} variant="outline">
                            {skill.name}
                          </Badge>
                        )) || <p className="text-muted-foreground">No specific skills required</p>}
                      </div>
                    </div>

                    <div>
                      <h3 className="font-semibold mb-2">Time Commitment</h3>
                      <p className="text-muted-foreground">
                        {task.duration_hours} hours total
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="applications" className="mt-4">
              <Card>
                <CardContent className="p-6">
                  {isOwner ? (
                    <div className="space-y-4">
                      {task.applications?.map((application) => (
                        <div key={application.id} className="p-4 border rounded-lg">
                          <div className="flex justify-between items-start mb-2">
                            <div>
                              <h4 className="font-medium">{application.profiles_ext?.display_name}</h4>
                              <p className="text-sm text-muted-foreground">
                                {application.profiles_ext?.department}
                              </p>
                            </div>
                            <Badge variant={
                              application.status === 'accepted' ? 'default' :
                              application.status === 'rejected' ? 'destructive' :
                              application.status === 'shortlist' ? 'secondary' : 'outline'
                            }>
                              {application.status}
                            </Badge>
                          </div>
                          <p className="text-sm text-muted-foreground">
                            Applied {new Date(application.created_at).toLocaleDateString()}
                          </p>
                        </div>
                      )) || <p className="text-muted-foreground">No applications yet</p>}
                    </div>
                  ) : (
                    <p className="text-muted-foreground">Only lab owners can view applications</p>
                  )}
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </div>

        <div className="space-y-6">
          {!isOwner && (
            <Card>
              <CardHeader>
                <CardTitle>Apply to Task</CardTitle>
                <CardDescription>
                  {hasApplied ? 'You have already applied to this task' : 'Submit your application'}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {!hasApplied && (
                  <>
                    <Button
                      onClick={handleApply}
                      disabled={applying}
                      className="w-full"
                    >
                      {applying ? 'Applying...' : 'Apply Now'}
                    </Button>

                    <div className="space-y-2">
                      <Button
                        onClick={generateColdEmail}
                        variant="outline"
                        className="w-full"
                      >
                        <Mail className="w-4 h-4 mr-2" />
                        Generate Cold Email
                      </Button>

                      {coldEmailTemplate && (
                        <div className="space-y-2">
                          <div className="p-3 bg-muted rounded-lg">
                            <pre className="text-xs whitespace-pre-wrap">{coldEmailTemplate}</pre>
                          </div>
                          <Button
                            onClick={copyEmailToClipboard}
                            variant="outline"
                            size="sm"
                            className="w-full"
                          >
                            {emailCopied ? (
                              <>
                                <Check className="w-4 h-4 mr-2" />
                                Copied!
                              </>
                            ) : (
                              <>
                                <Copy className="w-4 h-4 mr-2" />
                                Copy Email
                              </>
                            )}
                          </Button>
                        </div>
                      )}
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>Lab Information</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                <p><strong>Lab:</strong> {task.labs?.name}</p>
                <p><strong>Department:</strong> {task.labs?.department}</p>
                {task.labs?.description && (
                  <p><strong>Description:</strong> {task.labs.description}</p>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

