import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

export class RulesMatcher {
  constructor() {
    this.taxonomyCache = new Map();
    this.synonymCache = new Map();
  }

  async loadTaxonomy() {
    if (this.taxonomyCache.size === 0) {
      const { data: topics } = await supabase
        .from('taxonomy_topics')
        .select('id, slug, name, synonyms');
      
      const { data: skills } = await supabase
        .from('taxonomy_skills')
        .select('id, slug, name, synonyms');

      // Cache topics
      topics?.forEach(topic => {
        this.taxonomyCache.set(`topic_${topic.id}`, topic);
        this.synonymCache.set(topic.name.toLowerCase(), topic.id);
        if (topic.synonyms) {
          topic.synonyms.forEach(synonym => {
            this.synonymCache.set(synonym.toLowerCase(), topic.id);
          });
        }
      });

      // Cache skills
      skills?.forEach(skill => {
        this.taxonomyCache.set(`skill_${skill.id}`, skill);
        this.synonymCache.set(skill.name.toLowerCase(), skill.id);
        if (skill.synonyms) {
          skill.synonyms.forEach(synonym => {
            this.synonymCache.set(synonym.toLowerCase(), skill.id);
          });
        }
      });
    }
  }

  // Calculate skills overlap score (0-1)
  calculateSkillsScore(studentSkills, taskSkills) {
    if (!studentSkills || !taskSkills || taskSkills.length === 0) {
      return 0;
    }

    const studentSkillIds = new Set(studentSkills.map(s => s.skill_id));
    const taskSkillIds = new Set(taskSkills);
    
    const intersection = new Set([...studentSkillIds].filter(id => taskSkillIds.has(id)));
    const union = new Set([...studentSkillIds, ...taskSkillIds]);
    
    return intersection.size / union.size;
  }

  // Calculate topics overlap score (0-1) with synonym expansion
  calculateTopicsScore(studentTopics, taskTopics) {
    if (!studentTopics || !taskTopics || taskTopics.length === 0) {
      return 0;
    }

    const studentTopicIds = new Set(studentTopics.map(t => t.topic_id));
    const taskTopicIds = new Set(taskTopics);
    
    const intersection = new Set([...studentTopicIds].filter(id => taskTopicIds.has(id)));
    const union = new Set([...studentTopicIds, ...taskTopicIds]);
    
    return intersection.size / union.size;
  }

  // Calculate schedule fit score (0 or 1)
  calculateScheduleScore(studentAvailability, taskDuration) {
    if (!studentAvailability || !taskDuration) {
      return 0;
    }

    const weeklyHours = studentAvailability.weekly_hours || 0;
    return weeklyHours >= taskDuration ? 1 : 0;
  }

  // Calculate weighted match score
  calculateMatchScore(studentProfile, task, weights = {}) {
    const {
      skillsWeight = 0.4,
      topicsWeight = 0.3,
      scheduleWeight = 0.2,
      domainVerifiedWeight = 0.1
    } = weights;

    const skillsScore = this.calculateSkillsScore(studentProfile.skills, task.skills);
    const topicsScore = this.calculateTopicsScore(studentProfile.topics, task.topics);
    const scheduleScore = this.calculateScheduleScore(studentProfile.availability, task.duration_hours);
    const domainVerifiedScore = studentProfile.is_domain_verified ? 1 : 0;

    const totalScore = 
      (skillsScore * skillsWeight) +
      (topicsScore * topicsWeight) +
      (scheduleScore * scheduleWeight) +
      (domainVerifiedScore * domainVerifiedWeight);

    return {
      totalScore,
      breakdown: {
        skills: skillsScore,
        topics: topicsScore,
        schedule: scheduleScore,
        domainVerified: domainVerifiedScore
      },
      weights
    };
  }

  // Generate match reasons
  generateMatchReasons(breakdown, weights) {
    const reasons = [];
    
    if (breakdown.skills > 0.5) {
      reasons.push(`Strong skills match (${Math.round(breakdown.skills * 100)}%)`);
    } else if (breakdown.skills > 0.2) {
      reasons.push(`Some skills overlap (${Math.round(breakdown.skills * 100)}%)`);
    }

    if (breakdown.topics > 0.5) {
      reasons.push(`High topic interest (${Math.round(breakdown.topics * 100)}%)`);
    } else if (breakdown.topics > 0.2) {
      reasons.push(`Some topic overlap (${Math.round(breakdown.topics * 100)}%)`);
    }

    if (breakdown.schedule === 1) {
      reasons.push('Schedule fits your availability');
    } else if (breakdown.schedule === 0) {
      reasons.push('May exceed your weekly hours');
    }

    if (breakdown.domainVerified === 1) {
      reasons.push('UBC verified profile');
    }

    return reasons;
  }

  // Match student against micro-tasks
  async matchStudentToTasks(studentId) {
    try {
      await this.loadTaxonomy();

      // Get student profile with skills, topics, and availability
      const { data: studentProfile, error: profileError } = await supabase
        .from('profiles_ext')
        .select(`
          user_id,
          is_domain_verified,
          student_skills(skill_id, level, taxonomy_skills(slug, name)),
          student_topics(topic_id, interest_level, taxonomy_topics(slug, name)),
          student_availability(weekly_hours, timeslots)
        `)
        .eq('user_id', studentId)
        .single();

      if (profileError || !studentProfile) {
        throw new Error('Student profile not found');
      }

      // Get all open micro-tasks with lab info
      const { data: tasks, error: tasksError } = await supabase
        .from('micro_tasks')
        .select(`
          *,
          labs(name, department, owner_user_id)
        `)
        .eq('status', 'open');

      if (tasksError) {
        throw new Error('Failed to fetch tasks');
      }

      // Calculate matches
      const matches = tasks.map(task => {
        const matchResult = this.calculateMatchScore(studentProfile, task);
        const reasons = this.generateMatchReasons(matchResult.breakdown, matchResult.weights);
        
        return {
          task: {
            id: task.id,
            title: task.title,
            description: task.description,
            duration_hours: task.duration_hours,
            is_paid: task.is_paid,
            lab: task.labs,
            topics: task.topics,
            skills: task.skills
          },
          score: matchResult.totalScore,
          reasons
        };
      });

      // Sort by score (highest first)
      matches.sort((a, b) => b.score - a.score);

      return matches;
    } catch (error) {
      console.error('Error matching student to tasks:', error);
      throw error;
    }
  }

  // Match student against labs (for future use)
  async matchStudentToLabs(studentId) {
    try {
      await this.loadTaxonomy();

      // Get student profile
      const { data: studentProfile, error: profileError } = await supabase
        .from('profiles_ext')
        .select(`
          user_id,
          is_domain_verified,
          student_skills(skill_id, level, taxonomy_skills(slug, name)),
          student_topics(topic_id, interest_level, taxonomy_topics(slug, name)),
          student_availability(weekly_hours, timeslots)
        `)
        .eq('user_id', studentId)
        .single();

      if (profileError || !studentProfile) {
        throw new Error('Student profile not found');
      }

      // Get labs with their topics
      const { data: labs, error: labsError } = await supabase
        .from('labs')
        .select(`
          *,
          lab_topics(topic_id, confidence, taxonomy_topics(slug, name))
        `);

      if (labsError) {
        throw new Error('Failed to fetch labs');
      }

      // Calculate matches
      const matches = labs.map(lab => {
        const labTopics = lab.lab_topics?.map(lt => lt.topic_id) || [];
        const matchResult = this.calculateMatchScore(
          studentProfile, 
          { topics: labTopics, skills: [], duration_hours: 0 }
        );
        const reasons = this.generateMatchReasons(matchResult.breakdown, matchResult.weights);
        
        return {
          lab: {
            id: lab.id,
            name: lab.name,
            department: lab.department,
            website: lab.website,
            description: lab.description,
            topics: labTopics
          },
          score: matchResult.totalScore,
          reasons
        };
      });

      // Sort by score (highest first)
      matches.sort((a, b) => b.score - a.score);

      return matches;
    } catch (error) {
      console.error('Error matching student to labs:', error);
      throw error;
    }
  }
}

export const rulesMatcher = new RulesMatcher();

