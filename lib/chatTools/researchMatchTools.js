// Research Match Chat Tools
// Lightweight wrappers for Research Match APIs to be used in chat commands

import config from '../config.js';

/**
 * Check if user is domain verified
 */
async function checkDomainVerification(userId) {
  try {
    const response = await fetch(`${config.getSiteUrl()}/api/profile?userId=${userId}`);
    const data = await response.json();
    return data.profile?.is_domain_verified || false;
  } catch (error) {
    console.error('Error checking domain verification:', error);
    return false;
  }
}

/**
 * Get user profile role
 */
async function getUserRole(userId) {
  try {
    const response = await fetch(`${config.getSiteUrl()}/api/profile?userId=${userId}`);
    const data = await response.json();
    return data.profile?.role || null;
  } catch (error) {
    console.error('Error getting user role:', error);
    return null;
  }
}

/**
 * Parse command arguments
 */
function parseCommandArgs(command, args) {
  const parsed = {};
  
  // Parse filters for /opps command
  if (command === 'opps') {
    args.forEach(arg => {
      if (arg.startsWith('topic=')) {
        parsed.topic = arg.split('=')[1];
      } else if (arg.startsWith('skill=')) {
        parsed.skill = arg.split('=')[1];
      } else if (arg.startsWith('maxH=')) {
        parsed.duration = arg.split('=')[1];
      }
    });
  }
  
  return parsed;
}

/**
 * Format task as action card
 */
function formatTaskCard(task, index = 0) {
  return {
    type: 'researchMatch.task',
    title: task.title,
    description: task.description?.substring(0, 150) + '...',
    lab: task.labs?.name || 'Unknown Lab',
    duration: `${task.duration_hours}h`,
    isPaid: task.is_paid,
    taskId: task.id,
    actions: [
      {
        label: 'View Details',
        action: 'navigate',
        url: `/tasks/${task.id}`
      },
      {
        label: 'Apply',
        action: 'apply',
        taskId: task.id
      }
    ]
  };
}

/**
 * Format match as action card
 */
function formatMatchCard(match, index = 0) {
  return {
    type: 'researchMatch.match',
    title: match.task.title,
    description: match.task.description?.substring(0, 150) + '...',
    lab: match.task.lab?.name || 'Unknown Lab',
    score: `${Math.round(match.score * 100)}%`,
    reasons: match.reasons.slice(0, 2),
    taskId: match.task.id,
    actions: [
      {
        label: 'View Details',
        action: 'navigate',
        url: `/tasks/${match.task.id}`
      },
      {
        label: 'Apply',
        action: 'apply',
        taskId: match.task.id
      }
    ]
  };
}

/**
 * Format lab as action card
 */
function formatLabCard(lab, index = 0) {
  return {
    type: 'researchMatch.lab',
    title: lab.name,
    description: lab.description?.substring(0, 150) + '...',
    department: lab.department,
    website: lab.website,
    labId: lab.id,
    orcid: lab.orcid_primary,
    actions: [
      {
        label: 'View Lab',
        action: 'navigate',
        url: `/labs`
      },
      {
        label: 'Sync Publications',
        action: 'sync-orcid',
        labId: lab.id,
        orcid: lab.orcid_primary
      }
    ]
  };
}

/**
 * Command: /opps - Get research opportunities
 */
export async function handleOppsCommand(userId, args = []) {
  try {
    const isVerified = await checkDomainVerification(userId);
    if (!isVerified) {
      return {
        type: 'researchMatch.error',
        message: 'UBC verification required. Please complete your profile setup first.',
        actions: [
          {
            label: 'Complete Setup',
            action: 'navigate',
            url: '/onboarding'
          }
        ]
      };
    }

    const filters = parseCommandArgs('opps', args);
    const params = new URLSearchParams({
      userId,
      ...filters
    });

    const response = await fetch(`${config.getSiteUrl()}/api/micro-tasks?${params}`);
    const data = await response.json();

    if (!response.ok) {
      return {
        type: 'researchMatch.error',
        message: `Error fetching opportunities: ${data.error}`
      };
    }

    const tasks = data.tasks?.slice(0, 5) || [];
    
    if (tasks.length === 0) {
      return {
        type: 'researchMatch.info',
        message: 'No research opportunities found matching your criteria.',
        actions: [
          {
            label: 'Browse All Tasks',
            action: 'navigate',
            url: '/micro-tasks'
          }
        ]
      };
    }

    return {
      type: 'researchMatch.opportunities',
      message: `Found ${tasks.length} research opportunities:`,
      cards: tasks.map(formatTaskCard),
      actions: [
        {
          label: 'View All Tasks',
          action: 'navigate',
          url: '/micro-tasks'
        }
      ]
    };

  } catch (error) {
    console.error('Error in handleOppsCommand:', error);
    return {
      type: 'researchMatch.error',
      message: 'Failed to fetch research opportunities. Please try again.'
    };
  }
}

/**
 * Command: /matches - Get personalized matches
 */
export async function handleMatchesCommand(userId) {
  try {
    const isVerified = await checkDomainVerification(userId);
    if (!isVerified) {
      return {
        type: 'researchMatch.error',
        message: 'UBC verification required. Please complete your profile setup first.',
        actions: [
          {
            label: 'Complete Setup',
            action: 'navigate',
            url: '/onboarding'
          }
        ]
      };
    }

    const response = await fetch(`${config.getSiteUrl()}/api/matches?userId=${userId}&entityType=task`);
    const data = await response.json();

    if (!response.ok) {
      return {
        type: 'researchMatch.error',
        message: `Error fetching matches: ${data.error}`
      };
    }

    const matches = data.matches?.slice(0, 5) || [];
    
    if (matches.length === 0) {
      return {
        type: 'researchMatch.info',
        message: 'No matches found. Complete your profile with skills and interests for better matching.',
        actions: [
          {
            label: 'Update Profile',
            action: 'navigate',
            url: '/profile'
          }
        ]
      };
    }

    return {
      type: 'researchMatch.matches',
      message: `Found ${matches.length} personalized matches for you:`,
      cards: matches.map(formatMatchCard),
      actions: [
        {
          label: 'View All Matches',
          action: 'navigate',
          url: '/micro-tasks?tab=matches'
        }
      ]
    };

  } catch (error) {
    console.error('Error in handleMatchesCommand:', error);
    return {
      type: 'researchMatch.error',
      message: 'Failed to fetch matches. Please try again.'
    };
  }
}

/**
 * Command: /apply <taskId> - Apply to a task
 */
export async function handleApplyCommand(userId, args = []) {
  try {
    const taskId = args[0];
    if (!taskId) {
      return {
        type: 'researchMatch.error',
        message: 'Please provide a task ID. Usage: /apply <taskId>'
      };
    }

    const isVerified = await checkDomainVerification(userId);
    if (!isVerified) {
      return {
        type: 'researchMatch.error',
        message: 'UBC verification required. Please complete your profile setup first.',
        actions: [
          {
            label: 'Complete Setup',
            action: 'navigate',
            url: '/onboarding'
          }
        ]
      };
    }

    const response = await fetch(`${config.getSiteUrl()}/api/applications`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId,
        taskId
      })
    });

    const data = await response.json();

    if (!response.ok) {
      return {
        type: 'researchMatch.error',
        message: `Application failed: ${data.error}`
      };
    }

    return {
      type: 'researchMatch.success',
      message: `Successfully applied to task: ${data.application.micro_tasks?.title}`,
      actions: [
        {
          label: 'View Application',
          action: 'navigate',
          url: '/applications'
        },
        {
          label: 'View Task',
          action: 'navigate',
          url: `/tasks/${taskId}`
        }
      ]
    };

  } catch (error) {
    console.error('Error in handleApplyCommand:', error);
    return {
      type: 'researchMatch.error',
      message: 'Failed to apply to task. Please try again.'
    };
  }
}

/**
 * Command: /labs - Get user's labs (PI only)
 */
export async function handleLabsCommand(userId) {
  try {
    const isVerified = await checkDomainVerification(userId);
    if (!isVerified) {
      return {
        type: 'researchMatch.error',
        message: 'UBC verification required. Please complete your profile setup first.',
        actions: [
          {
            label: 'Complete Setup',
            action: 'navigate',
            url: '/onboarding'
          }
        ]
      };
    }

    const role = await getUserRole(userId);
    if (role !== 'pi') {
      return {
        type: 'researchMatch.info',
        message: 'This command is for Principal Investigators only. Students can use /opps or /matches to find opportunities.',
        actions: [
          {
            label: 'Find Opportunities',
            action: 'navigate',
            url: '/micro-tasks'
          }
        ]
      };
    }

    const response = await fetch(`${config.getSiteUrl()}/api/labs?userId=${userId}`);
    const data = await response.json();

    if (!response.ok) {
      return {
        type: 'researchMatch.error',
        message: `Error fetching labs: ${data.error}`
      };
    }

    const labs = data.labs || [];
    
    if (labs.length === 0) {
      return {
        type: 'researchMatch.info',
        message: 'No labs found. Create your first lab to start posting opportunities.',
        actions: [
          {
            label: 'Create Lab',
            action: 'navigate',
            url: '/labs'
          }
        ]
      };
    }

    return {
      type: 'researchMatch.labs',
      message: `Your labs (${labs.length}):`,
      cards: labs.map(formatLabCard),
      actions: [
        {
          label: 'Manage Labs',
          action: 'navigate',
          url: '/labs'
        }
      ]
    };

  } catch (error) {
    console.error('Error in handleLabsCommand:', error);
    return {
      type: 'researchMatch.error',
      message: 'Failed to fetch labs. Please try again.'
    };
  }
}

/**
 * Command: /sync-orcid <orcid> [labId] - Sync publications
 */
export async function handleSyncOrcidCommand(userId, args = []) {
  try {
    const orcid = args[0];
    const labId = args[1];

    if (!orcid) {
      return {
        type: 'researchMatch.error',
        message: 'Please provide an ORCID. Usage: /sync-orcid <orcid> [labId]'
      };
    }

    const isVerified = await checkDomainVerification(userId);
    if (!isVerified) {
      return {
        type: 'researchMatch.error',
        message: 'UBC verification required. Please complete your profile setup first.',
        actions: [
          {
            label: 'Complete Setup',
            action: 'navigate',
            url: '/onboarding'
          }
        ]
      };
    }

    const role = await getUserRole(userId);
    if (role !== 'pi') {
      return {
        type: 'researchMatch.error',
        message: 'This command is for Principal Investigators only.'
      };
    }

    // If no labId provided, get the first lab
    let targetLabId = labId;
    if (!targetLabId) {
      const labsResponse = await fetch(`${config.getSiteUrl()}/api/labs?userId=${userId}`);
      const labsData = await labsResponse.json();
      if (labsData.labs?.length > 0) {
        targetLabId = labsData.labs[0].id;
      } else {
        return {
          type: 'researchMatch.error',
          message: 'No labs found. Please create a lab first or specify a lab ID.',
          actions: [
            {
              label: 'Create Lab',
              action: 'navigate',
              url: '/labs'
            }
          ]
        };
      }
    }

    const response = await fetch(`${config.getSiteUrl()}/api/orcid-sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orcid,
        labId: targetLabId
      })
    });

    const data = await response.json();

    if (!response.ok) {
      return {
        type: 'researchMatch.error',
        message: `Sync failed: ${data.error}`
      };
    }

    const result = data.result;
    return {
      type: 'researchMatch.success',
      message: `Publications synced successfully! Added ${result.inserted} new publications, updated ${result.updated} existing. Found ${result.topics.length} research topics.`,
      actions: [
        {
          label: 'View Lab',
          action: 'navigate',
          url: '/labs'
        }
      ]
    };

  } catch (error) {
    console.error('Error in handleSyncOrcidCommand:', error);
    return {
      type: 'researchMatch.error',
      message: 'Failed to sync publications. Please try again.'
    };
  }
}

/**
 * Main command router
 */
export async function handleResearchMatchCommand(command, userId, args = []) {
  const commandMap = {
    'opps': handleOppsCommand,
    'matches': handleMatchesCommand,
    'apply': handleApplyCommand,
    'labs': handleLabsCommand,
    'sync-orcid': handleSyncOrcidCommand
  };

  const handler = commandMap[command];
  if (!handler) {
    return {
      type: 'researchMatch.error',
      message: `Unknown command: ${command}. Available commands: ${Object.keys(commandMap).join(', ')}`
    };
  }

  return await handler(userId, args);
}

/**
 * Check if Research Match chat tools are enabled
 */
export function isResearchMatchChatEnabled() {
  return config.researchMatch.chatTools;
}

/**
 * Get available commands
 */
export function getAvailableCommands() {
  return [
    {
      command: '/opps',
      description: 'Find research opportunities',
      usage: '/opps [topic=<id>] [skill=<id>] [maxH=<hours>]'
    },
    {
      command: '/matches',
      description: 'Get personalized matches',
      usage: '/matches'
    },
    {
      command: '/apply',
      description: 'Apply to a task',
      usage: '/apply <taskId>'
    },
    {
      command: '/labs',
      description: 'Manage your labs (PI only)',
      usage: '/labs'
    },
    {
      command: '/sync-orcid',
      description: 'Sync publications (PI only)',
      usage: '/sync-orcid <orcid> [labId]'
    }
  ];
}

