import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import { createProxyMiddleware } from 'http-proxy-middleware';
import { requestTransformer, responseTransformer } from './index';
import type { Request, Response, NextFunction } from 'express';

// Mock the proxy middleware
vi.mock('http-proxy-middleware', () => ({
  createProxyMiddleware: vi.fn(() => (req: Request, res: Response, next: NextFunction) => {
    // For testing, we'll just return a mock response
    if (req.path === '/api/model/chatCompletion' && req.method === 'POST') {
      if (req.body.stream) {
        // Streaming response
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.write('data: {"id":"cmpl-123","modelId":"qwen-max","choices":[{"index":0,"delta":{"role":"assistant","content":"Hello"},"finishReason":null}]}\n\n');
        res.write('data: {"id":"cmpl-123","modelId":"qwen-max","choices":[{"index":0,"delta":{"content":" World"},"finishReason":null}]}\n\n');
        res.write('data: {"id":"cmpl-123","modelId":"qwen-max","choices":[{"index":0,"delta":{},"finishReason":"stop"}]}\n\n');
        res.end();
      } else {
        // Non-streaming response
        res.json({
          id: 'cmpl-123',
          modelId: 'qwen-max',
          choices: [{
            index: 0,
            delta: {
              role: 'assistant',
              content: 'Hello World'
            },
            finishReason: 'stop'
          }]
        });
      }
    } else if (req.path === '/health') {
      res.json({ status: 'ok' });
    } else {
      res.status(404).json({ error: 'Not found' });
    }
  })
}));

describe('API Proxy', () => {
  let app: express.Application;
  
  beforeEach(() => {
    app = express();
    app.use(express.json());
    app.use(requestTransformer);
    app.use('/', createProxyMiddleware({} as any)); // Use mock proxy
  });
  
  afterEach(() => {
    vi.clearAllMocks();
  });
  
  describe('Request Transformation', () => {
    it('should convert Anthropic request to custom format', async () => {
      const anthropicRequest = {
        model: 'claude-3-opus-20240229',
        messages: [
          { role: 'user', content: 'Hello' }
        ],
        stream: false,
        max_tokens: 1000,
        temperature: 0.7
      };
      
      const response = await request(app)
        .post('/v1/messages')
        .send(anthropicRequest)
        .expect(200);
      
      expect(response.body).toHaveProperty('id');
      expect(response.body).toHaveProperty('object', 'message');
      expect(response.body).toHaveProperty('model', 'qwen-max');
      expect(response.body.choices[0].message.content).toBe('Hello World');
    });
    
    it('should handle tool calls in Anthropic request', async () => {
      const anthropicRequest = {
        model: 'claude-3-opus-20240229',
        messages: [
          { role: 'user', content: 'What is the weather in Boston?' }
        ],
        tools: [
          {
            type: 'function',
            function: {
              name: 'get_current_weather',
              description: 'Get the current weather',
              parameters: {
                type: 'object',
                properties: {
                  location: { type: 'string' }
                },
                required: ['location']
              }
            }
          }
        ],
        tool_choice: 'auto'
      };
      
      const response = await request(app)
        .post('/v1/messages')
        .send(anthropicRequest)
        .expect(200);
      
      expect(response.body).toHaveProperty('id');
      expect(response.body.choices[0].message.content).toBe('Hello World');
    });
    
    it('should validate Anthropic request format', async () => {
      const invalidRequest = {
        model: 'claude-3-opus-20240229',
        messages: [
          { role: 'invalid', content: 'Hello' } // Invalid role
        ]
      };
      
      const response = await request(app)
        .post('/v1/messages')
        .send(invalidRequest)
        .expect(400);
      
      expect(response.body).toHaveProperty('error', 'Invalid request format');
    });
  });
  
  describe('Response Transformation', () => {
    it('should convert custom streaming response to Anthropic format', async () => {
      const anthropicRequest = {
        model: 'claude-3-opus-20240229',
        messages: [
          { role: 'user', content: 'Hello' }
        ],
        stream: true
      };
      
      const response = await request(app)
        .post('/v1/messages')
        .send(anthropicRequest)
        .expect(200);
      
      expect(response.headers['content-type']).toContain('text/event-stream');
      
      // Check that we received multiple data chunks
      const lines = response.text.split('\n');
      const dataLines = lines.filter((line: string) => line.startsWith('data: '));
      
      expect(dataLines.length).toBeGreaterThan(0);
      
      // Check the first data chunk
      const firstChunk = JSON.parse(dataLines[0].slice(6));
      expect(firstChunk).toHaveProperty('object', 'message');
      expect(firstChunk).toHaveProperty('model', 'qwen-max');
      expect(firstChunk.choices[0].delta.content).toBe('Hello');
      
      // Check for [DONE] message
      expect(lines.some((line: string) => line === 'data: [DONE]')).toBe(true);
    });
    
    it('should convert custom non-streaming response to Anthropic format', async () => {
      const anthropicRequest = {
        model: 'claude-3-opus-20240229',
        messages: [
          { role: 'user', content: 'Hello' }
        ],
        stream: false
      };
      
      const response = await request(app)
        .post('/v1/messages')
        .send(anthropicRequest)
        .expect(200);
      
      expect(response.headers['content-type']).toContain('application/json');
      expect(response.body).toHaveProperty('object', 'message');
      expect(response.body).toHaveProperty('model', 'qwen-max');
      expect(response.body.choices[0].message.content).toBe('Hello World');
      expect(response.body.choices[0].finish_reason).toBe('stop');
    });
  });
  
  describe('Health Check', () => {
    it('should return health status', async () => {
      const response = await request(app)
        .get('/health')
        .expect(200);
      
      expect(response.body).toHaveProperty('status', 'ok');
      expect(response.body).toHaveProperty('timestamp');
    });
  });
});
