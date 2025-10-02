export function generateColdEmailTemplate(studentProfile, task, lab) {
  const studentName = studentProfile.display_name || 'Student';
  const studentDepartment = studentProfile.department || 'UBC';
  const labName = lab?.name || 'Research Lab';
  const piName = lab?.owner_user_id ? 'Dr. [PI Name]' : 'Dr. [PI Name]'; // Would need to fetch PI name
  const taskTitle = task?.title || 'Research Opportunity';
  const taskDescription = task?.description || 'This research opportunity';
  const labWebsite = lab?.website || '';

  // Extract relevant skills and topics from student profile
  const studentSkills = studentProfile.student_skills?.map(s => s.taxonomy_skills?.name).filter(Boolean) || [];
  const studentTopics = studentProfile.student_topics?.map(t => t.taxonomy_topics?.name).filter(Boolean) || [];
  
  // Extract task requirements
  const taskSkills = task?.skills?.map(s => s.name).filter(Boolean) || [];
  const taskTopics = task?.topics?.map(t => t.name).filter(Boolean) || [];

  // Find overlapping skills and topics
  const relevantSkills = studentSkills.filter(skill => 
    taskSkills.some(taskSkill => 
      taskSkill.toLowerCase().includes(skill.toLowerCase()) || 
      skill.toLowerCase().includes(taskSkill.toLowerCase())
    )
  );

  const relevantTopics = studentTopics.filter(topic => 
    taskTopics.some(taskTopic => 
      taskTopic.toLowerCase().includes(topic.toLowerCase()) || 
      topic.toLowerCase().includes(taskTopic.toLowerCase())
    )
  );

  const template = `Subject: Research Opportunity Application - ${taskTitle}

Dear ${piName},

I hope this email finds you well. My name is ${studentName}, and I am a student in the ${studentDepartment} at the University of British Columbia. I am writing to express my strong interest in the research opportunity: "${taskTitle}".

${taskDescription}

I believe I would be an excellent fit for this position based on my background and interests:

${relevantSkills.length > 0 ? `• Relevant Skills: ${relevantSkills.join(', ')}` : ''}
${relevantTopics.length > 0 ? `• Research Interests: ${relevantTopics.join(', ')}` : ''}
• Time Commitment: I am available for ${studentProfile.student_availability?.weekly_hours || 'flexible'} hours per week
• Duration: I can commit to the ${task?.duration_hours || 'specified'} hour duration of this project

${studentProfile.student_skills?.length > 0 ? `
Additional Skills:
${studentProfile.student_skills.slice(0, 3).map(s => `• ${s.taxonomy_skills?.name} (Level ${s.level}/5)`).join('\n')}
` : ''}

${studentProfile.student_topics?.length > 0 ? `
Research Interests:
${studentProfile.student_topics.slice(0, 3).map(t => `• ${t.taxonomy_topics?.name} (Interest Level ${t.interest_level}/5)`).join('\n')}
` : ''}

I am particularly drawn to this opportunity because it aligns with my academic goals and research interests. I am eager to contribute to your lab's research while gaining valuable hands-on experience.

I have attached my resume and transcript for your review. I would welcome the opportunity to discuss this position further and learn more about your research.

Thank you for considering my application. I look forward to hearing from you.

Best regards,
${studentName}
${studentDepartment}
University of British Columbia
[Your Contact Information]

${labWebsite ? `Lab Website: ${labWebsite}` : ''}`;

  return template;
}

export function generateGenericColdEmailTemplate(task, lab) {
  const labName = lab?.name || 'Research Lab';
  const piName = 'Dr. [PI Name]';
  const taskTitle = task?.title || 'Research Opportunity';
  const taskDescription = task?.description || 'This research opportunity';
  const labWebsite = lab?.website || '';

  const template = `Subject: Research Opportunity Application - ${taskTitle}

Dear ${piName},

I hope this email finds you well. My name is [Your Name], and I am a student at the University of British Columbia. I am writing to express my strong interest in the research opportunity: "${taskTitle}".

${taskDescription}

I believe I would be an excellent fit for this position based on my background and interests:

• Relevant Skills: [List your relevant skills]
• Research Interests: [List your research interests]
• Time Commitment: I am available for [X] hours per week
• Duration: I can commit to the ${task?.duration_hours || 'specified'} hour duration of this project

I am particularly drawn to this opportunity because it aligns with my academic goals and research interests. I am eager to contribute to your lab's research while gaining valuable hands-on experience.

I have attached my resume and transcript for your review. I would welcome the opportunity to discuss this position further and learn more about your research.

Thank you for considering my application. I look forward to hearing from you.

Best regards,
[Your Name]
[Your Department]
University of British Columbia
[Your Contact Information]

${labWebsite ? `Lab Website: ${labWebsite}` : ''}`;

  return template;
}

