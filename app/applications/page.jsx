'use client';

import { useState, useEffect } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Clock, MapPin, Users, ExternalLink, Eye } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import DomainVerificationGate from '@/components/DomainVerificationGate';
import Link from 'next/link';

export default function ApplicationsPage() {
  const { user } = useAuth();
  const [applications, setApplications] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (user) {
      fetchApplications();
    }
  }, [user]);

  const fetchApplications = async () => {
    try {
      const response = await fetch(`/api/applications?userId=${user.id}`);
      const data = await response.json();
      if (response.ok) {
        setApplications(data.applications || []);
      } else {
        console.error('Error fetching applications:', data.error);
      }
    } catch (error) {
      console.error('Error fetching applications:', error);
    } finally {
      setLoading(false);
    }
  };

  const getStatusColor = (status) => {
    switch (status) {
      case 'accepted':
        return 'bg-green-100 text-green-800';
      case 'rejected':
        return 'bg-red-100 text-red-800';
      case 'shortlist':
        return 'bg-blue-100 text-blue-800';
      case 'completed':
        return 'bg-purple-100 text-purple-800';
      default:
        return 'bg-gray-100 text-gray-800';
    }
  };

  const getStatusIcon = (status) => {
    switch (status) {
      case 'accepted':
        return '✅';
      case 'rejected':
        return '❌';
      case 'shortlist':
        return '⭐';
      case 'completed':
        return '🎉';
      default:
        return '📝';
    }
  };

  const groupedApplications = applications.reduce((acc, app) => {
    if (!acc[app.status]) {
      acc[app.status] = [];
    }
    acc[app.status].push(app);
    return acc;
  }, {});

  const statusOrder = ['submitted', 'shortlist', 'accepted', 'completed', 'rejected'];

  if (loading) {
    return <div className="p-6">Loading applications...</div>;
  }

  return (
    <DomainVerificationGate>
      <div className="p-6 max-w-6xl mx-auto">
        <div className="mb-6">
          <h1 className="text-3xl font-bold mb-2">My Applications</h1>
          <p className="text-muted-foreground">
            Track your research opportunity applications
          </p>
        </div>

      {applications.length === 0 ? (
        <Card>
          <CardContent className="p-6 text-center">
            <p className="text-muted-foreground mb-4">No applications yet</p>
            <Link href="/micro-tasks">
              <Button>Browse Opportunities</Button>
            </Link>
          </CardContent>
        </Card>
      ) : (
        <Tabs defaultValue="all" className="w-full">
          <TabsList className="grid w-full grid-cols-6">
            <TabsTrigger value="all">All ({applications.length})</TabsTrigger>
            <TabsTrigger value="submitted">
              Submitted ({groupedApplications.submitted?.length || 0})
            </TabsTrigger>
            <TabsTrigger value="shortlist">
              Shortlist ({groupedApplications.shortlist?.length || 0})
            </TabsTrigger>
            <TabsTrigger value="accepted">
              Accepted ({groupedApplications.accepted?.length || 0})
            </TabsTrigger>
            <TabsTrigger value="completed">
              Completed ({groupedApplications.completed?.length || 0})
            </TabsTrigger>
            <TabsTrigger value="rejected">
              Rejected ({groupedApplications.rejected?.length || 0})
            </TabsTrigger>
          </TabsList>

          <TabsContent value="all" className="mt-6">
            <div className="space-y-4">
              {applications.map((application) => (
                <ApplicationCard key={application.id} application={application} />
              ))}
            </div>
          </TabsContent>

          {statusOrder.map((status) => (
            <TabsContent key={status} value={status} className="mt-6">
              <div className="space-y-4">
                {groupedApplications[status]?.map((application) => (
                  <ApplicationCard key={application.id} application={application} />
                )) || (
                  <Card>
                    <CardContent className="p-6 text-center">
                      <p className="text-muted-foreground">
                        No {status} applications
                      </p>
                    </CardContent>
                  </Card>
                )}
              </div>
            </TabsContent>
          ))}
        </Tabs>
      )}
      </div>
    </DomainVerificationGate>
  );
}

function ApplicationCard({ application }) {
  const task = application.micro_tasks;
  const lab = task?.labs;

  return (
    <Card className="hover:shadow-md transition-shadow">
      <CardHeader>
        <div className="flex justify-between items-start">
          <div>
            <CardTitle className="text-lg">{task?.title}</CardTitle>
            <CardDescription className="flex items-center gap-2 mt-1">
              <MapPin className="w-4 h-4" />
              {lab?.name}
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-2xl">{getStatusIcon(application.status)}</span>
            <Badge className={getStatusColor(application.status)}>
              {application.status.charAt(0).toUpperCase() + application.status.slice(1)}
            </Badge>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <div className="flex items-center gap-4 text-sm text-muted-foreground mb-4">
          <div className="flex items-center gap-1">
            <Clock className="w-4 h-4" />
            {task?.duration_hours}h
          </div>
          <div className="flex items-center gap-1">
            <Users className="w-4 h-4" />
            {lab?.department}
          </div>
          <div className="text-xs">
            Applied {new Date(application.created_at).toLocaleDateString()}
          </div>
        </div>

        <p className="text-sm text-muted-foreground mb-4 line-clamp-2">
          {task?.description}
        </p>

        <div className="flex gap-2">
          <Link href={`/tasks/${task?.id}`}>
            <Button variant="outline" size="sm">
              <Eye className="w-4 h-4 mr-2" />
              View Task
            </Button>
          </Link>
          {lab?.website && (
            <Button variant="outline" size="sm" asChild>
              <a
                href={lab.website}
                target="_blank"
                rel="noopener noreferrer"
              >
                <ExternalLink className="w-4 h-4 mr-2" />
                Lab Website
              </a>
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function getStatusIcon(status) {
  switch (status) {
    case 'accepted':
      return '✅';
    case 'rejected':
      return '❌';
    case 'shortlist':
      return '⭐';
    case 'completed':
      return '🎉';
    default:
      return '📝';
  }
}

function getStatusColor(status) {
  switch (status) {
    case 'accepted':
      return 'bg-green-100 text-green-800';
    case 'rejected':
      return 'bg-red-100 text-red-800';
    case 'shortlist':
      return 'bg-blue-100 text-blue-800';
    case 'completed':
      return 'bg-purple-100 text-purple-800';
    default:
      return 'bg-gray-100 text-gray-800';
  }
}
