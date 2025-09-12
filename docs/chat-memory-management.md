# Chat Memory Management

This document describes the smart memory management system implemented to prevent chat crashes when conversation history becomes too large.

## Problem

Previously, the chat system would send the entire conversation history to Gemini API, which could cause crashes when:
- Conversation history becomes very long (100+ messages)
- Individual messages are very long
- Total token count exceeds API limits

## Solution

The new memory management system implements a multi-layered approach:

### 1. Message Truncation
- Limits the number of messages sent to Gemini (default: 20)
- Truncates individual messages that are too long (default: 2000 characters)
- Uses a sliding window approach to keep recent messages

### 2. Conversation Summarization
- Automatically summarizes older messages when conversation grows
- Preserves important context while reducing token usage
- Uses Gemini itself to create intelligent summaries

### 3. Token Management
- Estimates token usage before sending to API
- Applies memory management when approaching limits
- Configurable token limits and estimation ratios

### 4. Smart Configuration
- Environment variable configuration
- Different settings for development vs production
- Comprehensive logging and monitoring

## Configuration

The system can be configured via environment variables:

```bash
# Maximum messages to keep in context
CHAT_MAX_MESSAGES=20

# Rough token limit (conservative estimate)
CHAT_MAX_TOKENS=30000

# Start summarizing when we have more than this many messages
CHAT_SUMMARY_THRESHOLD=10

# Maximum length for individual message content
CHAT_MAX_MESSAGE_LENGTH=2000

# Temperature for conversation summarization (0.0-1.0)
CHAT_SUMMARY_TEMPERATURE=0.3

# Maximum tokens for conversation summary
CHAT_MAX_SUMMARY_TOKENS=500

# Enable memory management logging
CHAT_MEMORY_LOGGING=true

# Token estimation ratio (characters per token)
CHAT_TOKEN_RATIO=4

# Include conversation summary in system prompt
CHAT_INCLUDE_SUMMARY=true

# Minimum messages before applying memory management
CHAT_MIN_MESSAGES=5
```

## How It Works

1. **Message Analysis**: When a chat request comes in, the system analyzes the conversation history
2. **Memory Check**: Checks if memory management is needed based on message count and token estimation
3. **Smart Truncation**: If needed, keeps recent messages and summarizes older ones
4. **Context Preservation**: Includes conversation summary in system prompt to maintain context
5. **Monitoring**: Logs memory management statistics for monitoring and optimization

## Memory Management Statistics

The system tracks and logs:
- Original message count
- Managed message count
- Messages truncated
- Whether conversation was summarized
- Memory efficiency percentage
- Memory reduction percentage

## Benefits

- **Prevents Crashes**: No more crashes due to large conversation histories
- **Maintains Context**: Intelligent summarization preserves important context
- **Configurable**: Flexible configuration for different environments
- **Efficient**: Reduces API costs by sending fewer tokens
- **Transparent**: Comprehensive logging and monitoring

## Implementation Details

The memory management is implemented in:
- `lib/chatMemoryConfig.js` - Configuration and utilities
- `app/api/citation-jobs/process/route.js` - ChatMemoryManager class and integration

The system is automatically applied to all chat requests processed through the background job system.
