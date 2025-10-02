'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { GraduationCap, Microscope, ArrowRight, ArrowLeft } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';

export default function OnboardingPage() {
  const { user } = useAuth();
  const router = useRouter();
  const [currentStep, setCurrentStep] = useState(1);
  const [role, setRole] = useState('');
  const [loading, setLoading] = useState(false);
  const [taxonomy, setTaxonomy] = useState({
    topics: [],
    skills: []
  });

  // Student form data
  const [studentData, setStudentData] = useState({
    displayName: '',
    department: '',
    weeklyHours: 5,
    selectedSkills: [],
    selectedTopics: [],
    timeslots: []
  });

  // PI form data
  const [piData, setPiData] = useState({
    displayName: '',
    department: '',
    orcid: '',
    labName: '',
    labDepartment: '',
    labWebsite: '',
    labDescription: ''
  });

  useEffect(() => {
    fetchTaxonomy();
  }, []);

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

  const handleStudentSkillToggle = (skillId, skillName) => {
    setStudentData(prev => {
      const existing = prev.selectedSkills.find(s => s.skillId === skillId);
      if (existing) {
        return {
          ...prev,
          selectedSkills: prev.selectedSkills.filter(s => s.skillId !== skillId)
        };
      } else {
        return {
          ...prev,
          selectedSkills: [...prev.selectedSkills, { skillId, name: skillName, level: 3 }]
        };
      }
    });
  };

  const handleStudentTopicToggle = (topicId, topicName) => {
    setStudentData(prev => {
      const existing = prev.selectedTopics.find(t => t.topicId === topicId);
      if (existing) {
        return {
          ...prev,
          selectedTopics: prev.selectedTopics.filter(t => t.topicId !== topicId)
        };
      } else {
        return {
          ...prev,
          selectedTopics: [...prev.selectedTopics, { topicId, name: topicName, interestLevel: 3 }]
        };
      }
    });
  };

  const handleStudentSkillLevelChange = (skillId, level) => {
    setStudentData(prev => ({
      ...prev,
      selectedSkills: prev.selectedSkills.map(s => 
        s.skillId === skillId ? { ...s, level } : s
      )
    }));
  };

  const handleStudentTopicLevelChange = (topicId, interestLevel) => {
    setStudentData(prev => ({
      ...prev,
      selectedTopics: prev.selectedTopics.map(t => 
        t.topicId === topicId ? { ...t, interestLevel } : t
      )
    }));
  };

  const handleSubmit = async () => {
    setLoading(true);
    try {
      if (role === 'student') {
        await handleStudentSubmit();
      } else {
        await handlePISubmit();
      }
    } catch (error) {
      console.error('Error during onboarding:', error);
      alert('Error during onboarding. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleStudentSubmit = async () => {
    // Create profile
    const profileResponse = await fetch('/api/profile', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId: user.id,
        role: 'student',
        displayName: studentData.displayName,
        department: studentData.department,
        gpaRedacted: true
      })
    });

    if (!profileResponse.ok) {
      throw new Error('Failed to create profile');
    }

    // Add skills
    if (studentData.selectedSkills.length > 0) {
      await fetch('/api/profile/skills', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: user.id,
          skills: studentData.selectedSkills
        })
      });
    }

    // Add topics
    if (studentData.selectedTopics.length > 0) {
      await fetch('/api/profile/topics', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: user.id,
          topics: studentData.selectedTopics
        })
      });
    }

    // Add availability
    await fetch('/api/profile/availability', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId: user.id,
        weeklyHours: studentData.weeklyHours,
        timeslots: studentData.timeslots
      })
    });

    router.push('/micro-tasks');
  };

  const handlePISubmit = async () => {
    // Create profile
    const profileResponse = await fetch('/api/profile', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId: user.id,
        role: 'pi',
        displayName: piData.displayName,
        department: piData.department,
        orcid: piData.orcid,
        gpaRedacted: true
      })
    });

    if (!profileResponse.ok) {
      throw new Error('Failed to create profile');
    }

    // Create lab
    const labResponse = await fetch('/api/labs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId: user.id,
        name: piData.labName,
        department: piData.labDepartment,
        website: piData.labWebsite,
        orcidPrimary: piData.orcid,
        description: piData.labDescription
      })
    });

    if (!labResponse.ok) {
      throw new Error('Failed to create lab');
    }

    router.push('/labs');
  };

  const canProceed = () => {
    if (currentStep === 1) return role !== '';
    if (currentStep === 2) {
      if (role === 'student') {
        return studentData.displayName && studentData.department;
      } else {
        return piData.displayName && piData.department && piData.labName;
      }
    }
    if (currentStep === 3) {
      if (role === 'student') {
        return studentData.selectedSkills.length > 0 || studentData.selectedTopics.length > 0;
      } else {
        return true; // PI step 3 is optional
      }
    }
    return true;
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 p-6">
      <div className="max-w-4xl mx-auto">
        <div className="text-center mb-8">
          <h1 className="text-4xl font-bold text-gray-900 mb-4">
            Welcome to UBC Research Match
          </h1>
          <p className="text-xl text-gray-600">
            Let's set up your profile to get started
          </p>
        </div>

        <Card className="mb-8">
          <CardContent className="p-6">
            <div className="flex justify-center mb-6">
              <div className="flex items-center space-x-4">
                {[1, 2, 3].map((step) => (
                  <div key={step} className="flex items-center">
                    <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-medium ${
                      step <= currentStep 
                        ? 'bg-blue-600 text-white' 
                        : 'bg-gray-200 text-gray-600'
                    }`}>
                      {step}
                    </div>
                    {step < 3 && (
                      <div className={`w-16 h-1 mx-2 ${
                        step < currentStep ? 'bg-blue-600' : 'bg-gray-200'
                      }`} />
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-6">
              {currentStep === 1 && (
                <div>
                  <h2 className="text-2xl font-semibold mb-6 text-center">
                    What describes you best?
                  </h2>
                  <div className="grid md:grid-cols-2 gap-6">
                    <Card 
                      className={`cursor-pointer transition-all ${
                        role === 'student' ? 'ring-2 ring-blue-600 bg-blue-50' : 'hover:shadow-md'
                      }`}
                      onClick={() => setRole('student')}
                    >
                      <CardContent className="p-6 text-center">
                        <GraduationCap className="w-12 h-12 mx-auto mb-4 text-blue-600" />
                        <h3 className="text-xl font-semibold mb-2">Student</h3>
                        <p className="text-gray-600">
                          Looking for research opportunities to build your academic profile
                        </p>
                      </CardContent>
                    </Card>

                    <Card 
                      className={`cursor-pointer transition-all ${
                        role === 'pi' ? 'ring-2 ring-blue-600 bg-blue-50' : 'hover:shadow-md'
                      }`}
                      onClick={() => setRole('pi')}
                    >
                      <CardContent className="p-6 text-center">
                        <Microscope className="w-12 h-12 mx-auto mb-4 text-blue-600" />
                        <h3 className="text-xl font-semibold mb-2">Principal Investigator</h3>
                        <p className="text-gray-600">
                          Looking to recruit students for your research projects
                        </p>
                      </CardContent>
                    </Card>
                  </div>
                </div>
              )}

              {currentStep === 2 && (
                <div>
                  <h2 className="text-2xl font-semibold mb-6 text-center">
                    Basic Information
                  </h2>
                  {role === 'student' ? (
                    <div className="space-y-4">
                      <div className="grid md:grid-cols-2 gap-4">
                        <div>
                          <Label htmlFor="displayName">Full Name *</Label>
                          <Input
                            id="displayName"
                            value={studentData.displayName}
                            onChange={(e) => setStudentData(prev => ({ ...prev, displayName: e.target.value }))}
                            placeholder="Your full name"
                          />
                        </div>
                        <div>
                          <Label htmlFor="department">Department *</Label>
                          <Input
                            id="department"
                            value={studentData.department}
                            onChange={(e) => setStudentData(prev => ({ ...prev, department: e.target.value }))}
                            placeholder="e.g., Biology, Computer Science"
                          />
                        </div>
                      </div>
                      <div>
                        <Label htmlFor="weeklyHours">Weekly Availability (hours)</Label>
                        <Input
                          id="weeklyHours"
                          type="number"
                          min="1"
                          max="40"
                          value={studentData.weeklyHours}
                          onChange={(e) => setStudentData(prev => ({ ...prev, weeklyHours: parseInt(e.target.value) || 0 }))}
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div className="grid md:grid-cols-2 gap-4">
                        <div>
                          <Label htmlFor="piDisplayName">Full Name *</Label>
                          <Input
                            id="piDisplayName"
                            value={piData.displayName}
                            onChange={(e) => setPiData(prev => ({ ...prev, displayName: e.target.value }))}
                            placeholder="Dr. Your Name"
                          />
                        </div>
                        <div>
                          <Label htmlFor="piDepartment">Department *</Label>
                          <Input
                            id="piDepartment"
                            value={piData.department}
                            onChange={(e) => setPiData(prev => ({ ...prev, department: e.target.value }))}
                            placeholder="e.g., Biology, Computer Science"
                          />
                        </div>
                      </div>
                      <div>
                        <Label htmlFor="orcid">ORCID ID</Label>
                        <Input
                          id="orcid"
                          value={piData.orcid}
                          onChange={(e) => setPiData(prev => ({ ...prev, orcid: e.target.value }))}
                          placeholder="0000-0000-0000-0000"
                        />
                      </div>
                      <div>
                        <Label htmlFor="labName">Lab Name *</Label>
                        <Input
                          id="labName"
                          value={piData.labName}
                          onChange={(e) => setPiData(prev => ({ ...prev, labName: e.target.value }))}
                          placeholder="Your Research Lab"
                        />
                      </div>
                      <div className="grid md:grid-cols-2 gap-4">
                        <div>
                          <Label htmlFor="labDepartment">Lab Department</Label>
                          <Input
                            id="labDepartment"
                            value={piData.labDepartment}
                            onChange={(e) => setPiData(prev => ({ ...prev, labDepartment: e.target.value }))}
                            placeholder="e.g., Biology, Computer Science"
                          />
                        </div>
                        <div>
                          <Label htmlFor="labWebsite">Lab Website</Label>
                          <Input
                            id="labWebsite"
                            value={piData.labWebsite}
                            onChange={(e) => setPiData(prev => ({ ...prev, labWebsite: e.target.value }))}
                            placeholder="https://yourlab.ubc.ca"
                          />
                        </div>
                      </div>
                      <div>
                        <Label htmlFor="labDescription">Lab Description</Label>
                        <Textarea
                          id="labDescription"
                          value={piData.labDescription}
                          onChange={(e) => setPiData(prev => ({ ...prev, labDescription: e.target.value }))}
                          placeholder="Brief description of your research focus..."
                          rows={3}
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {currentStep === 3 && role === 'student' && (
                <div>
                  <h2 className="text-2xl font-semibold mb-6 text-center">
                    Skills & Interests
                  </h2>
                  <Tabs defaultValue="skills" className="w-full">
                    <TabsList className="grid w-full grid-cols-2">
                      <TabsTrigger value="skills">Skills ({studentData.selectedSkills.length})</TabsTrigger>
                      <TabsTrigger value="topics">Research Topics ({studentData.selectedTopics.length})</TabsTrigger>
                    </TabsList>
                    
                    <TabsContent value="skills" className="mt-6">
                      <div className="space-y-4">
                        <p className="text-sm text-gray-600">
                          Select your skills and rate your proficiency (1-5)
                        </p>
                        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                          {taxonomy.skills.map((skill) => {
                            const selected = studentData.selectedSkills.find(s => s.skillId === skill.id);
                            return (
                              <div key={skill.id} className="space-y-2">
                                <div className="flex items-center space-x-2">
                                  <Checkbox
                                    id={`skill-${skill.id}`}
                                    checked={!!selected}
                                    onCheckedChange={() => handleStudentSkillToggle(skill.id, skill.name)}
                                  />
                                  <Label htmlFor={`skill-${skill.id}`} className="text-sm">
                                    {skill.name}
                                  </Label>
                                </div>
                                {selected && (
                                  <div className="flex space-x-1">
                                    {[1, 2, 3, 4, 5].map((level) => (
                                      <button
                                        key={level}
                                        onClick={() => handleStudentSkillLevelChange(skill.id, level)}
                                        className={`w-6 h-6 rounded text-xs ${
                                          selected.level >= level 
                                            ? 'bg-blue-600 text-white' 
                                            : 'bg-gray-200 text-gray-600'
                                        }`}
                                      >
                                        {level}
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </TabsContent>
                    
                    <TabsContent value="topics" className="mt-6">
                      <div className="space-y-4">
                        <p className="text-sm text-gray-600">
                          Select your research interests and rate your interest level (1-5)
                        </p>
                        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                          {taxonomy.topics.map((topic) => {
                            const selected = studentData.selectedTopics.find(t => t.topicId === topic.id);
                            return (
                              <div key={topic.id} className="space-y-2">
                                <div className="flex items-center space-x-2">
                                  <Checkbox
                                    id={`topic-${topic.id}`}
                                    checked={!!selected}
                                    onCheckedChange={() => handleStudentTopicToggle(topic.id, topic.name)}
                                  />
                                  <Label htmlFor={`topic-${topic.id}`} className="text-sm">
                                    {topic.name}
                                  </Label>
                                </div>
                                {selected && (
                                  <div className="flex space-x-1">
                                    {[1, 2, 3, 4, 5].map((level) => (
                                      <button
                                        key={level}
                                        onClick={() => handleStudentTopicLevelChange(topic.id, level)}
                                        className={`w-6 h-6 rounded text-xs ${
                                          selected.interestLevel >= level 
                                            ? 'bg-blue-600 text-white' 
                                            : 'bg-gray-200 text-gray-600'
                                        }`}
                                      >
                                        {level}
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </TabsContent>
                  </Tabs>
                </div>
              )}

              {currentStep === 3 && role === 'pi' && (
                <div>
                  <h2 className="text-2xl font-semibold mb-6 text-center">
                    Almost Done!
                  </h2>
                  <div className="text-center space-y-4">
                    <p className="text-gray-600">
                      Your lab profile has been created. You can now:
                    </p>
                    <ul className="text-left max-w-md mx-auto space-y-2">
                      <li>• Sync publications using your ORCID</li>
                      <li>• Create micro-tasks for students</li>
                      <li>• Review student applications</li>
                    </ul>
                  </div>
                </div>
              )}
            </div>

            <div className="flex justify-between mt-8">
              <Button
                variant="outline"
                onClick={() => setCurrentStep(prev => Math.max(1, prev - 1))}
                disabled={currentStep === 1}
              >
                <ArrowLeft className="w-4 h-4 mr-2" />
                Back
              </Button>
              
              {currentStep < 3 ? (
                <Button
                  onClick={() => setCurrentStep(prev => prev + 1)}
                  disabled={!canProceed()}
                >
                  Next
                  <ArrowRight className="w-4 h-4 ml-2" />
                </Button>
              ) : (
                <Button
                  onClick={handleSubmit}
                  disabled={!canProceed() || loading}
                >
                  {loading ? 'Setting up...' : 'Complete Setup'}
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

