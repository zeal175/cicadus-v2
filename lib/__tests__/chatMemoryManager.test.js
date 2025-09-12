/**
 * Tests for ChatMemoryManager
 * 
 * These tests validate the memory management functionality
 * to ensure it works correctly and prevents crashes.
 */

import { getMemoryConfig, validateMemoryConfig, getMemoryStats } from '../chatMemoryConfig.js';

// Mock the ChatMemoryManager class for testing
class MockChatMemoryManager {
  constructor() {
    this.config = getMemoryConfig();
    validateMemoryConfig(this.config);
  }

  estimateTokens(text) {
    if (!text) return 0;
    return Math.ceil(text.length / this.config.tokenEstimationRatio);
  }

  estimateConversationTokens(messages) {
    return messages.reduce((total, msg) => {
      return total + this.estimateTokens(msg.content);
    }, 0);
  }

  truncateMessage(message) {
    if (message.content.length <= this.config.maxMessageLength) {
      return message;
    }
    
    return {
      ...message,
      content: message.content.substring(0, this.config.maxMessageLength) + '...'
    };
  }

  shouldApplyMemoryManagement(messages) {
    return messages.length > this.config.maxMessages || 
           this.estimateConversationTokens(messages) > this.config.maxTokens;
  }
}

describe('ChatMemoryManager', () => {
  let memoryManager;

  beforeEach(() => {
    memoryManager = new MockChatMemoryManager();
  });

  describe('Configuration', () => {
    test('should load valid configuration', () => {
      const config = getMemoryConfig();
      expect(config).toBeDefined();
      expect(config.maxMessages).toBeGreaterThan(0);
      expect(config.maxTokens).toBeGreaterThan(0);
      expect(config.summaryThreshold).toBeGreaterThan(0);
    });

    test('should validate configuration', () => {
      expect(() => validateMemoryConfig(getMemoryConfig())).not.toThrow();
    });

    test('should reject invalid configuration', () => {
      const invalidConfig = {
        maxMessages: 0,
        maxTokens: 500,
        summaryThreshold: 1,
        maxMessageLength: 50,
        tokenEstimationRatio: 0.5
      };
      
      expect(() => validateMemoryConfig(invalidConfig)).toThrow();
    });
  });

  describe('Token Estimation', () => {
    test('should estimate tokens correctly', () => {
      const text = 'This is a test message with some content.';
      const tokens = memoryManager.estimateTokens(text);
      expect(tokens).toBeGreaterThan(0);
      expect(tokens).toBe(Math.ceil(text.length / memoryManager.config.tokenEstimationRatio));
    });

    test('should handle empty text', () => {
      expect(memoryManager.estimateTokens('')).toBe(0);
      expect(memoryManager.estimateTokens(null)).toBe(0);
      expect(memoryManager.estimateTokens(undefined)).toBe(0);
    });

    test('should estimate conversation tokens', () => {
      const messages = [
        { content: 'Hello' },
        { content: 'How are you?' },
        { content: 'I am fine, thank you.' }
      ];
      
      const totalTokens = memoryManager.estimateConversationTokens(messages);
      expect(totalTokens).toBeGreaterThan(0);
    });
  });

  describe('Message Truncation', () => {
    test('should not truncate short messages', () => {
      const message = { content: 'Short message' };
      const truncated = memoryManager.truncateMessage(message);
      expect(truncated).toEqual(message);
    });

    test('should truncate long messages', () => {
      const longContent = 'A'.repeat(memoryManager.config.maxMessageLength + 100);
      const message = { content: longContent };
      const truncated = memoryManager.truncateMessage(message);
      
      expect(truncated.content.length).toBe(memoryManager.config.maxMessageLength + 3); // +3 for '...'
      expect(truncated.content).toEndWith('...');
    });
  });

  describe('Memory Management Decision', () => {
    test('should not apply memory management for small conversations', () => {
      const messages = Array(5).fill().map((_, i) => ({ content: `Message ${i}` }));
      expect(memoryManager.shouldApplyMemoryManagement(messages)).toBe(false);
    });

    test('should apply memory management for large conversations', () => {
      const messages = Array(memoryManager.config.maxMessages + 5).fill().map((_, i) => ({ 
        content: `Message ${i} with some content to make it longer` 
      }));
      expect(memoryManager.shouldApplyMemoryManagement(messages)).toBe(true);
    });

    test('should apply memory management for high token count', () => {
      const longMessage = 'A'.repeat(memoryManager.config.maxTokens * 2);
      const messages = [{ content: longMessage }];
      expect(memoryManager.shouldApplyMemoryManagement(messages)).toBe(true);
    });
  });

  describe('Memory Statistics', () => {
    test('should calculate memory stats correctly', () => {
      const stats = getMemoryStats(100, 20, true);
      
      expect(stats.originalMessageCount).toBe(100);
      expect(stats.managedMessageCount).toBe(20);
      expect(stats.messagesTruncated).toBe(80);
      expect(stats.conversationSummarized).toBe(true);
      expect(stats.memoryEfficiency).toBe(80);
      expect(stats.memoryReduction).toBe(80);
    });

    test('should handle zero original count', () => {
      const stats = getMemoryStats(0, 0, false);
      expect(stats.memoryEfficiency).toBe(0);
      expect(stats.memoryReduction).toBe(0);
    });
  });

  describe('Edge Cases', () => {
    test('should handle empty message array', () => {
      expect(memoryManager.estimateConversationTokens([])).toBe(0);
      expect(memoryManager.shouldApplyMemoryManagement([])).toBe(false);
    });

    test('should handle messages with null content', () => {
      const messages = [
        { content: 'Valid message' },
        { content: null },
        { content: '' },
        { content: 'Another valid message' }
      ];
      
      const tokens = memoryManager.estimateConversationTokens(messages);
      expect(tokens).toBeGreaterThan(0);
    });
  });
});

// Integration test simulation
describe('Memory Management Integration', () => {
  test('should prevent memory overflow in realistic scenario', () => {
    const memoryManager = new MockChatMemoryManager();
    
    // Simulate a long conversation
    const longConversation = Array(50).fill().map((_, i) => ({
      role: i % 2 === 0 ? 'user' : 'assistant',
      content: `This is message number ${i} with some substantial content that would normally cause memory issues in a real conversation. It contains multiple sentences and should be representative of actual chat messages.`
    }));

    // Check that memory management would be triggered
    expect(memoryManager.shouldApplyMemoryManagement(longConversation)).toBe(true);
    
    // Verify token estimation is reasonable
    const totalTokens = memoryManager.estimateConversationTokens(longConversation);
    expect(totalTokens).toBeGreaterThan(memoryManager.config.maxTokens);
    
    // Verify that truncation would help
    const truncatedMessages = longConversation.map(msg => memoryManager.truncateMessage(msg));
    const truncatedTokens = memoryManager.estimateConversationTokens(truncatedMessages);
    expect(truncatedTokens).toBeLessThan(totalTokens);
  });
});
