// Test data seeding script for UBC Research Match MVP
// This script creates test users, labs, and micro-tasks for validation

const { createClient } = require('@supabase/supabase-js');

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

async function seedTestData() {
  console.log('🌱 Seeding test data for UBC Research Match MVP...');

  try {
    // Create test PI user profile
    const { data: piProfile, error: piError } = await supabase
      .from('profiles_ext')
      .upsert({
        user_id: '00000000-0000-0000-0000-000000000001',
        role: 'pi',
        is_domain_verified: true,
        display_name: 'Dr. Sarah Chen',
        department: 'Biology',
        orcid: '0000-0000-0000-0001',
        timezone: 'America/Vancouver'
      })
      .select()
      .single();

    if (piError) {
      console.error('Error creating PI profile:', piError);
      return;
    }

    console.log('✅ Created PI profile:', piProfile.display_name);

    // Create test student user profile
    const { data: studentProfile, error: studentError } = await supabase
      .from('profiles_ext')
      .upsert({
        user_id: '00000000-0000-0000-0000-000000000002',
        role: 'student',
        is_domain_verified: true,
        display_name: 'Alex Johnson',
        department: 'Biology',
        timezone: 'America/Vancouver'
      })
      .select()
      .single();

    if (studentError) {
      console.error('Error creating student profile:', studentError);
      return;
    }

    console.log('✅ Created student profile:', studentProfile.display_name);

    // Get taxonomy data
    const { data: topics } = await supabase
      .from('taxonomy_topics')
      .select('id, name')
      .limit(5);

    const { data: skills } = await supabase
      .from('taxonomy_skills')
      .select('id, name')
      .limit(5);

    // Add student skills and topics
    if (topics && skills) {
      const studentSkills = skills.slice(0, 3).map(skill => ({
        user_id: studentProfile.user_id,
        skill_id: skill.id,
        level: Math.floor(Math.random() * 3) + 3 // Level 3-5
      }));

      const studentTopics = topics.slice(0, 3).map(topic => ({
        user_id: studentProfile.user_id,
        topic_id: topic.id,
        interest_level: Math.floor(Math.random() * 3) + 3 // Level 3-5
      }));

      await supabase.from('student_skills').upsert(studentSkills);
      await supabase.from('student_topics').upsert(studentTopics);

      // Add student availability
      await supabase.from('student_availability').upsert({
        user_id: studentProfile.user_id,
        weekly_hours: 10,
        timeslots: []
      });

      console.log('✅ Added student skills, topics, and availability');

      // Create test lab
      const { data: lab, error: labError } = await supabase
        .from('labs')
        .insert({
          owner_user_id: piProfile.user_id,
          name: 'Chen Lab - Molecular Biology',
          department: 'Biology',
          website: 'https://chenlab.ubc.ca',
          orcid_primary: '0000-0000-0000-0001',
          description: 'We study molecular mechanisms of cell division and cancer biology using cutting-edge techniques.'
        })
        .select()
        .single();

      if (labError) {
        console.error('Error creating lab:', labError);
        return;
      }

      console.log('✅ Created lab:', lab.name);

      // Add lab topics
      const labTopics = topics.slice(0, 3).map(topic => ({
        lab_id: lab.id,
        topic_id: topic.id,
        confidence: Math.floor(Math.random() * 3) + 3 // Confidence 3-5
      }));

      await supabase.from('lab_topics').upsert(labTopics);
      console.log('✅ Added lab topics');

      // Create test micro-tasks
      const microTasks = [
        {
          lab_id: lab.id,
          title: 'Literature Review: CRISPR Applications in Cancer',
          description: 'Conduct a comprehensive literature review on recent CRISPR applications in cancer research. Focus on papers from 2023-2024 and create a summary document.',
          topics: [topics[0]?.id, topics[1]?.id].filter(Boolean),
          skills: [skills[0]?.id, skills[1]?.id].filter(Boolean),
          duration_hours: 8,
          is_paid: false,
          status: 'open'
        },
        {
          lab_id: lab.id,
          title: 'Data Analysis: qPCR Results',
          description: 'Analyze qPCR data from our recent experiment using R. Create visualizations and statistical analysis of gene expression patterns.',
          topics: [topics[1]?.id, topics[2]?.id].filter(Boolean),
          skills: [skills[1]?.id, skills[2]?.id].filter(Boolean),
          duration_hours: 6,
          is_paid: true,
          status: 'open'
        },
        {
          lab_id: lab.id,
          title: 'Cell Culture Maintenance',
          description: 'Help maintain our cell culture lines. Training will be provided. This is a great opportunity to learn basic lab techniques.',
          topics: [topics[2]?.id].filter(Boolean),
          skills: [skills[2]?.id, skills[3]?.id].filter(Boolean),
          duration_hours: 4,
          is_paid: false,
          status: 'open'
        }
      ];

      const { data: createdTasks, error: tasksError } = await supabase
        .from('micro_tasks')
        .insert(microTasks)
        .select();

      if (tasksError) {
        console.error('Error creating micro-tasks:', tasksError);
        return;
      }

      console.log('✅ Created micro-tasks:', createdTasks.length);

      // Create test lab publications
      const publications = [
        {
          lab_id: lab.id,
          doi: '10.1038/nature12345',
          title: 'CRISPR-mediated gene editing in cancer cell lines',
          abstract: 'We demonstrate the efficacy of CRISPR-Cas9 in editing oncogenes in various cancer cell lines...',
          year: 2024,
          sources: { semantic_scholar: true, crossref: true },
          topics: [topics[0]?.id, topics[1]?.id].filter(Boolean)
        },
        {
          lab_id: lab.id,
          doi: '10.1126/science.abc1234',
          title: 'Novel approaches to qPCR data analysis',
          abstract: 'This study presents new statistical methods for analyzing qPCR data with improved accuracy...',
          year: 2023,
          sources: { semantic_scholar: true, crossref: true },
          topics: [topics[1]?.id, topics[2]?.id].filter(Boolean)
        }
      ];

      await supabase.from('lab_publications').insert(publications);
      console.log('✅ Created lab publications:', publications.length);

      console.log('\n🎉 Test data seeding completed successfully!');
      console.log('\nTest accounts:');
      console.log('PI: Dr. Sarah Chen (sarah.chen@ubc.ca)');
      console.log('Student: Alex Johnson (alex.johnson@ubc.ca)');
      console.log('\nYou can now test the matching functionality!');

    } else {
      console.error('❌ Could not fetch taxonomy data');
    }

  } catch (error) {
    console.error('❌ Error seeding test data:', error);
  }
}

// Run the seeding script
if (require.main === module) {
  seedTestData();
}

module.exports = { seedTestData };

