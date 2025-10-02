'use client';

import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Checkbox } from '@/components/ui/checkbox';
import { Upload, FileText, GraduationCap, Settings, Save, Trash2 } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import PDFUpload from '@/components/PDFUpload';

export default function ProfilePage() {
  const { user } = useAuth();
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [taxonomy, setTaxonomy] = useState({
    topics: [],
    skills: []
  });

  // Form data
  const [formData, setFormData] = useState({
    displayName: '',
    department: '',
    orcid: '',
    timezone: 'America/Vancouver',
    gpaRedacted: true
  });

  // Student-specific data
  const [studentData, setStudentData] = useState({
    selectedSkills: [],
    selectedTopics: [],
    weeklyHours: 5,
    timeslots: []
  });

  // File uploads
  const [resumeFile, setResumeFile] = useState(null);
  const [transcriptFile, setTranscriptFile] = useState(null);
  const [uploading, setUploading] = useState({
    resume: false,
    transcript: false
  });

  useEffect(() => {
    if (user) {
      fetchProfile();
      fetchTaxonomy();
    }
  }, [user]);

  const fetchProfile = async () => {
    try {
      const response = await fetch(`/api/profile?userId=${user.id}`);
      const data = await response.json();
      if (response.ok) {
        setProfile(data.profile);
        setFormData({
          displayName: data.profile.display_name || '',
          department: data.profile.department || '',
          orcid: data.profile.orcid || '',
          timezone: data.profile.timezone || 'America/Vancouver',
          gpaRedacted: data.profile.gpa_redacted !== false
        });
        
        if (data.profile.role === 'student') {
          setStudentData({
            selectedSkills: data.profile.student_skills?.map(s => ({
              skillId: s.skill_id,
              name: s.taxonomy_skills?.name,
              level: s.level
            })) || [],
            selectedTopics: data.profile.student_topics?.map(t => ({
              topicId: t.topic_id,
              name: t.taxonomy_topics?.name,
              interestLevel: t.interest_level
            })) || [],
            weeklyHours: data.profile.student_availability?.weekly_hours || 5,
            timeslots: data.profile.student_availability?.timeslots || []
          });
        }
      } else {
        console.error('Error fetching profile:', data.error);
      }
    } catch (error) {
      console.error('Error fetching profile:', error);
    } finally {
      setLoading(false);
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

  const handleSaveProfile = async () => {
    setSaving(true);
    try {
      const response = await fetch('/api/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: user.id,
          role: profile.role,
          displayName: formData.displayName,
          department: formData.department,
          orcid: formData.orcid,
          timezone: formData.timezone,
          gpaRedacted: formData.gpaRedacted
        })
      });

      if (response.ok) {
        alert('Profile updated successfully!');
        fetchProfile(); // Refresh data
      } else {
        const data = await response.json();
        alert('Error updating profile: ' + data.error);
      }
    } catch (error) {
      console.error('Error updating profile:', error);
      alert('Error updating profile');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveStudentData = async () => {
    setSaving(true);
    try {
      // Save skills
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

      // Save topics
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

      // Save availability
      await fetch('/api/profile/availability', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: user.id,
          weeklyHours: studentData.weeklyHours,
          timeslots: studentData.timeslots
        })
      });

      alert('Student profile updated successfully!');
      fetchProfile(); // Refresh data
    } catch (error) {
      console.error('Error updating student data:', error);
      alert('Error updating student data');
    } finally {
      setSaving(false);
    }
  };

  const handleFileUpload = async (file, type) => {
    setUploading(prev => ({ ...prev, [type]: true }));
    try {
      // Get presigned URL
      const presignResponse = await fetch('/api/profile/uploads/presign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: user.id,
          fileType: type,
          fileName: file.name
        })
      });

      const presignData = await presignResponse.json();
      if (!presignResponse.ok) {
        throw new Error(presignData.error);
      }

      // Upload file
      const uploadResponse = await fetch(presignData.signedUrl, {
        method: 'PUT',
        body: file,
        headers: {
          'Content-Type': file.type
        }
      });

      if (!uploadResponse.ok) {
        throw new Error('Upload failed');
      }

      // Confirm upload
      const confirmResponse = await fetch('/api/profile/uploads/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: user.id,
          fileType: type,
          filePath: presignData.path
        })
      });

      if (confirmResponse.ok) {
        alert(`${type === 'resume' ? 'Resume' : 'Transcript'} uploaded successfully!`);
        fetchProfile(); // Refresh to show new file
      } else {
        const confirmData = await confirmResponse.json();
        throw new Error(confirmData.error);
      }
    } catch (error) {
      console.error(`Error uploading ${type}:`, error);
      alert(`Error uploading ${type}: ${error.message}`);
    } finally {
      setUploading(prev => ({ ...prev, [type]: false }));
    }
  };

  const handleSkillToggle = (skillId, skillName) => {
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

  const handleTopicToggle = (topicId, topicName) => {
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

  const handleSkillLevelChange = (skillId, level) => {
    setStudentData(prev => ({
      ...prev,
      selectedSkills: prev.selectedSkills.map(s => 
        s.skillId === skillId ? { ...s, level } : s
      )
    }));
  };

  const handleTopicLevelChange = (topicId, interestLevel) => {
    setStudentData(prev => ({
      ...prev,
      selectedTopics: prev.selectedTopics.map(t => 
        t.topicId === topicId ? { ...t, interestLevel } : t
      )
    }));
  };

  if (loading) {
    return <div className="p-6">Loading profile...</div>;
  }

  if (!profile) {
    return (
      <div className="p-6">
        <Card>
          <CardContent className="p-6 text-center">
            <p className="text-muted-foreground">Profile not found</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <div className="mb-6">
        <h1 className="text-3xl font-bold mb-2">Profile Settings</h1>
        <p className="text-muted-foreground">
          Manage your profile information and preferences
        </p>
      </div>

      <Tabs defaultValue="basic" className="w-full">
        <TabsList className="grid w-full grid-cols-4">
          <TabsTrigger value="basic">Basic Info</TabsTrigger>
          {profile.role === 'student' && (
            <>
              <TabsTrigger value="skills">Skills & Topics</TabsTrigger>
              <TabsTrigger value="availability">Availability</TabsTrigger>
            </>
          )}
          <TabsTrigger value="documents">Documents</TabsTrigger>
        </TabsList>

        <TabsContent value="basic" className="mt-6">
          <Card>
            <CardHeader>
              <CardTitle>Basic Information</CardTitle>
              <CardDescription>
                Update your basic profile information
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid md:grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="displayName">Display Name</Label>
                  <Input
                    id="displayName"
                    value={formData.displayName}
                    onChange={(e) => setFormData(prev => ({ ...prev, displayName: e.target.value }))}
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

              {profile.role === 'pi' && (
                <div>
                  <Label htmlFor="orcid">ORCID ID</Label>
                  <Input
                    id="orcid"
                    value={formData.orcid}
                    onChange={(e) => setFormData(prev => ({ ...prev, orcid: e.target.value }))}
                    placeholder="0000-0000-0000-0000"
                  />
                </div>
              )}

              <div className="flex items-center space-x-2">
                <Switch
                  id="gpaRedacted"
                  checked={formData.gpaRedacted}
                  onCheckedChange={(checked) => setFormData(prev => ({ ...prev, gpaRedacted: checked }))}
                />
                <Label htmlFor="gpaRedacted">Redact GPA from transcripts by default</Label>
              </div>

              <div className="flex items-center space-x-2">
                <Badge variant={profile.is_domain_verified ? 'default' : 'destructive'}>
                  {profile.is_domain_verified ? 'UBC Verified' : 'Not Verified'}
                </Badge>
                <span className="text-sm text-muted-foreground">
                  {profile.is_domain_verified 
                    ? 'Your UBC email address is verified' 
                    : 'Please use a UBC email address for verification'
                  }
                </span>
              </div>

              <Button onClick={handleSaveProfile} disabled={saving}>
                <Save className="w-4 h-4 mr-2" />
                {saving ? 'Saving...' : 'Save Changes'}
              </Button>
            </CardContent>
          </Card>
        </TabsContent>

        {profile.role === 'student' && (
          <>
            <TabsContent value="skills" className="mt-6">
              <Card>
                <CardHeader>
                  <CardTitle>Skills & Research Interests</CardTitle>
                  <CardDescription>
                    Update your skills and research interests for better matching
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <Tabs defaultValue="skills" className="w-full">
                    <TabsList className="grid w-full grid-cols-2">
                      <TabsTrigger value="skills">Skills ({studentData.selectedSkills.length})</TabsTrigger>
                      <TabsTrigger value="topics">Research Topics ({studentData.selectedTopics.length})</TabsTrigger>
                    </TabsList>
                    
                    <TabsContent value="skills" className="mt-6">
                      <div className="space-y-4">
                        <p className="text-sm text-muted-foreground">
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
                                    onCheckedChange={() => handleSkillToggle(skill.id, skill.name)}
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
                                        onClick={() => handleSkillLevelChange(skill.id, level)}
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
                        <p className="text-sm text-muted-foreground">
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
                                    onCheckedChange={() => handleTopicToggle(topic.id, topic.name)}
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
                                        onClick={() => handleTopicLevelChange(topic.id, level)}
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

                  <div className="mt-6">
                    <Button onClick={handleSaveStudentData} disabled={saving}>
                      <Save className="w-4 h-4 mr-2" />
                      {saving ? 'Saving...' : 'Save Skills & Topics'}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="availability" className="mt-6">
              <Card>
                <CardHeader>
                  <CardTitle>Availability</CardTitle>
                  <CardDescription>
                    Set your weekly availability for research opportunities
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div>
                    <Label htmlFor="weeklyHours">Weekly Hours Available</Label>
                    <Input
                      id="weeklyHours"
                      type="number"
                      min="1"
                      max="40"
                      value={studentData.weeklyHours}
                      onChange={(e) => setStudentData(prev => ({ 
                        ...prev, 
                        weeklyHours: parseInt(e.target.value) || 0 
                      }))}
                    />
                  </div>

                  <Button onClick={handleSaveStudentData} disabled={saving}>
                    <Save className="w-4 h-4 mr-2" />
                    {saving ? 'Saving...' : 'Save Availability'}
                  </Button>
                </CardContent>
              </Card>
            </TabsContent>
          </>
        )}

        <TabsContent value="documents" className="mt-6">
          <Card>
            <CardHeader>
              <CardTitle>Documents</CardTitle>
              <CardDescription>
                Upload your resume and transcript for better matching
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid md:grid-cols-2 gap-6">
                <div className="space-y-4">
                  <div className="flex items-center gap-2">
                    <FileText className="w-5 h-5" />
                    <h3 className="font-semibold">Resume</h3>
                  </div>
                  
                  {profile.resume_path ? (
                    <div className="space-y-2">
                      <p className="text-sm text-green-600">✓ Resume uploaded</p>
                      <Button variant="outline" size="sm">
                        <FileText className="w-4 h-4 mr-2" />
                        View Resume
                      </Button>
                    </div>
                  ) : (
                    <PDFUpload
                      onFileSelect={(file) => setResumeFile(file)}
                      onUpload={() => handleFileUpload(resumeFile, 'resume')}
                      uploading={uploading.resume}
                      file={resumeFile}
                    />
                  )}
                </div>

                <div className="space-y-4">
                  <div className="flex items-center gap-2">
                    <GraduationCap className="w-5 h-5" />
                    <h3 className="font-semibold">Transcript</h3>
                  </div>
                  
                  {profile.transcript_path ? (
                    <div className="space-y-2">
                      <p className="text-sm text-green-600">✓ Transcript uploaded</p>
                      <Button variant="outline" size="sm">
                        <FileText className="w-4 h-4 mr-2" />
                        View Transcript
                      </Button>
                    </div>
                  ) : (
                    <PDFUpload
                      onFileSelect={(file) => setTranscriptFile(file)}
                      onUpload={() => handleFileUpload(transcriptFile, 'transcript')}
                      uploading={uploading.transcript}
                      file={transcriptFile}
                    />
                  )}
                </div>
              </div>

              <div className="text-sm text-muted-foreground">
                <p>
                  <strong>Note:</strong> Your GPA will be {formData.gpaRedacted ? 'redacted' : 'visible'} 
                  from transcripts by default. You can change this setting in Basic Info.
                </p>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

