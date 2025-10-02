'use client';

import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Search, Filter, Clock, DollarSign, MapPin, Users, Star } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import DomainVerificationGate from '@/components/DomainVerificationGate';
import Link from 'next/link';

export default function MicroTasksPage() {
  const { user } = useAuth();
  const [tasks, setTasks] = useState([]);
  const [matches, setMatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState({
    search: '',
    topic: '',
    skill: '',
    duration: '',
    isPaid: ''
  });
  const [taxonomy, setTaxonomy] = useState({
    topics: [],
    skills: []
  });

  useEffect(() => {
    if (user) {
      fetchTasks();
      fetchMatches();
      fetchTaxonomy();
    }
  }, [user]);

  useEffect(() => {
    if (user) {
      fetchTasks();
    }
  }, [filters]);

  const fetchTasks = async () => {
    try {
      const params = new URLSearchParams({
        userId: user.id,
        ...Object.fromEntries(Object.entries(filters).filter(([_, v]) => v))
      });

      const response = await fetch(`/api/micro-tasks?${params}`);
      const data = await response.json();
      if (response.ok) {
        setTasks(data.tasks || []);
      } else {
        console.error('Error fetching tasks:', data.error);
      }
    } catch (error) {
      console.error('Error fetching tasks:', error);
    } finally {
      setLoading(false);
    }
  };

  const fetchMatches = async () => {
    try {
      const response = await fetch(`/api/matches?userId=${user.id}&entityType=task`);
      const data = await response.json();
      if (response.ok) {
        setMatches(data.matches || []);
      } else {
        console.error('Error fetching matches:', data.error);
      }
    } catch (error) {
      console.error('Error fetching matches:', error);
    }
  };

  const fetchTaxonomy = async () => {
    try {
      const [topicsRes, skillsRes] = await Promise.all([
        fetch('/api/taxonomy/topics'),
        fetch('/api/taxonomy/skills')
      ]);
      
      const [topicsData, skillsData] = await Promise.all([
        topicsRes.json(),
        skillsRes.json()
      ]);

      if (topicsRes.ok && skillsRes.ok) {
        setTaxonomy({
          topics: topicsData.topics || [],
          skills: skillsData.skills || []
        });
      }
    } catch (error) {
      console.error('Error fetching taxonomy:', error);
    }
  };

  const handleFilterChange = (key, value) => {
    setFilters(prev => ({ ...prev, [key]: value }));
  };

  const clearFilters = () => {
    setFilters({
      search: '',
      topic: '',
      skill: '',
      duration: '',
      isPaid: ''
    });
  };

  if (loading) {
    return <div className="p-6">Loading micro-tasks...</div>;
  }

  return (
    <DomainVerificationGate>
      <div className="p-6 max-w-7xl mx-auto">
        <div className="mb-6">
          <h1 className="text-3xl font-bold mb-2">Micro-Tasks</h1>
          <p className="text-muted-foreground">
            Find research opportunities that fit your skills and schedule
          </p>
        </div>

      <Tabs defaultValue="all" className="w-full">
        <TabsList className="grid w-full grid-cols-3">
          <TabsTrigger value="all">All Tasks ({tasks.length})</TabsTrigger>
          <TabsTrigger value="matches">My Matches ({matches.length})</TabsTrigger>
          <TabsTrigger value="filters">Filters</TabsTrigger>
        </TabsList>

        <TabsContent value="all" className="mt-6">
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {tasks.map((task) => (
              <TaskCard key={task.id} task={task} />
            ))}
          </div>
          {tasks.length === 0 && (
            <Card>
              <CardContent className="p-6 text-center">
                <p className="text-muted-foreground">No tasks found matching your criteria</p>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="matches" className="mt-6">
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {matches.map((match) => (
              <MatchCard key={match.task.id} match={match} />
            ))}
          </div>
          {matches.length === 0 && (
            <Card>
              <CardContent className="p-6 text-center">
                <p className="text-muted-foreground">No matches found. Complete your profile to get better matches!</p>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="filters" className="mt-6">
          <Card>
            <CardHeader>
              <CardTitle>Filter Tasks</CardTitle>
              <CardDescription>Narrow down your search</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <Label htmlFor="search">Search</Label>
                  <div className="relative">
                    <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="search"
                      placeholder="Search tasks..."
                      value={filters.search}
                      onChange={(e) => handleFilterChange('search', e.target.value)}
                      className="pl-10"
                    />
                  </div>
                </div>

                <div>
                  <Label htmlFor="topic">Research Topic</Label>
                  <Select value={filters.topic} onValueChange={(value) => handleFilterChange('topic', value)}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select topic" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="">All Topics</SelectItem>
                      {taxonomy.topics.map((topic) => (
                        <SelectItem key={topic.id} value={topic.id.toString()}>
                          {topic.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label htmlFor="skill">Required Skill</Label>
                  <Select value={filters.skill} onValueChange={(value) => handleFilterChange('skill', value)}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select skill" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="">All Skills</SelectItem>
                      {taxonomy.skills.map((skill) => (
                        <SelectItem key={skill.id} value={skill.id.toString()}>
                          {skill.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label htmlFor="duration">Max Duration (hours)</Label>
                  <Select value={filters.duration} onValueChange={(value) => handleFilterChange('duration', value)}>
                    <SelectTrigger>
                      <SelectValue placeholder="Any duration" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="">Any Duration</SelectItem>
                      <SelectItem value="5">5 hours or less</SelectItem>
                      <SelectItem value="10">10 hours or less</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label htmlFor="isPaid">Compensation</Label>
                  <Select value={filters.isPaid} onValueChange={(value) => handleFilterChange('isPaid', value)}>
                    <SelectTrigger>
                      <SelectValue placeholder="Any compensation" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="">Any</SelectItem>
                      <SelectItem value="true">Paid</SelectItem>
                      <SelectItem value="false">Volunteer</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="flex gap-2">
                <Button onClick={clearFilters} variant="outline">
                  Clear Filters
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
      </div>
    </DomainVerificationGate>
  );
}

function TaskCard({ task }) {
  return (
    <Card className="hover:shadow-md transition-shadow">
      <CardHeader>
        <div className="flex justify-between items-start">
          <div>
            <CardTitle className="text-lg">{task.title}</CardTitle>
            <CardDescription className="flex items-center gap-2 mt-1">
              <MapPin className="w-4 h-4" />
              {task.labs?.name}
            </CardDescription>
          </div>
          {task.is_paid && (
            <Badge variant="secondary" className="bg-green-100 text-green-800">
              <DollarSign className="w-3 h-3 mr-1" />
              Paid
            </Badge>
          )}
        </div>
      </CardHeader>
      <CardContent>
        <p className="text-sm text-muted-foreground mb-4 line-clamp-3">
          {task.description}
        </p>
        
        <div className="flex items-center gap-4 text-sm text-muted-foreground mb-4">
          <div className="flex items-center gap-1">
            <Clock className="w-4 h-4" />
            {task.duration_hours}h
          </div>
          <div className="flex items-center gap-1">
            <Users className="w-4 h-4" />
            {task.labs?.department}
          </div>
        </div>

        <Link href={`/tasks/${task.id}`}>
          <Button className="w-full">View Details</Button>
        </Link>
      </CardContent>
    </Card>
  );
}

function MatchCard({ match }) {
  return (
    <Card className="hover:shadow-md transition-shadow border-green-200">
      <CardHeader>
        <div className="flex justify-between items-start">
          <div>
            <CardTitle className="text-lg">{match.task.title}</CardTitle>
            <CardDescription className="flex items-center gap-2 mt-1">
              <MapPin className="w-4 h-4" />
              {match.task.lab?.name}
            </CardDescription>
          </div>
          <div className="flex items-center gap-1 text-green-600">
            <Star className="w-4 h-4" />
            <span className="text-sm font-medium">{Math.round(match.score * 100)}%</span>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <p className="text-sm text-muted-foreground mb-3 line-clamp-2">
          {match.task.description}
        </p>
        
        <div className="space-y-2 mb-4">
          <div className="flex items-center gap-4 text-sm text-muted-foreground">
            <div className="flex items-center gap-1">
              <Clock className="w-4 h-4" />
              {match.task.duration_hours}h
            </div>
            {match.task.is_paid && (
              <div className="flex items-center gap-1 text-green-600">
                <DollarSign className="w-4 h-4" />
                Paid
              </div>
            )}
          </div>
          
          <div className="text-xs text-muted-foreground">
            <strong>Why this matches:</strong>
            <ul className="list-disc list-inside mt-1">
              {match.reasons.slice(0, 2).map((reason, index) => (
                <li key={index}>{reason}</li>
              ))}
            </ul>
          </div>
        </div>

        <Link href={`/tasks/${match.task.id}`}>
          <Button className="w-full">View Details</Button>
        </Link>
      </CardContent>
    </Card>
  );
}
