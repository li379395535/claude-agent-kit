import { describe, it, expect, beforeAll, afterAll } from 'bun:test';
import fetch from 'node-fetch';
import { startServer } from '../server';
import type { OpenAIRequest, OpenAIResponse } from '../server';
import type { Server } from 'bun';

let server: Server;

describe('OpenAI Chat Completions API', () => {
  let port: number;
  let serverUrl: string;

  beforeAll(() => {
    // Start the server on a random available port
    server = startServer(0); // 0 means let Bun choose a random available port
    port = server.port;
    serverUrl = `http://localhost:${port}`;
    console.log(`Test server running at ${serverUrl}`);
  });

  afterAll(() => {
    // Stop the server
    server.stop();
  });

  it('should return 400 for missing messages parameter', async () => {
    const response = await fetch(`${serverUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    });

    expect(response.status).toBe(400);
    const data = await response.json();
    expect(data.error).toBeDefined();
    expect(data.error.message).toBe('Missing required parameter: messages');
  });

  it('should return 400 for no user message', async () => {
    const response = await fetch(`${serverUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messages: [
          {
            role: 'system',
            content: 'You are a helpful assistant.',
          },
        ],
      }),
    });

    expect(response.status).toBe(400);
    const data = await response.json();
    expect(data.error).toBeDefined();
    expect(data.error.message).toBe('No user message found in request');
  });

  it('should return 200 with valid response for simple query', async () => {
    const response = await fetch(`${serverUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'gpt-3.5-turbo',
        messages: [
          {
            role: 'system',
            content: 'You are a helpful assistant.',
          },
          {
            role: 'user',
            content: 'Hello, how are you?',
          },
        ],
      }),
    });

    expect(response.status).toBe(200);
    const data: OpenAIResponse = await response.json();
    
    // Verify response structure
    expect(data.id).toBeDefined();
    expect(data.object).toBe('chat.completion');
    expect(data.created).toBeDefined();
    expect(data.model).toBe('gpt-3.5-turbo');
    expect(data.usage).toBeDefined();
    expect(data.choices).toBeDefined();
    expect(data.choices.length).toBe(1);
    
    // Verify choice structure
    expect(data.choices[0].index).toBe(0);
    expect(data.choices[0].message).toBeDefined();
    expect(data.choices[0].message.role).toBe('assistant');
    expect(data.choices[0].message.content).toBeDefined();
    expect(data.choices[0].finish_reason).toBeDefined();
    
    // Verify usage structure
    expect(data.usage.prompt_tokens).toBeDefined();
    expect(data.usage.completion_tokens).toBeDefined();
    expect(data.usage.total_tokens).toBeDefined();
  });

  it('should handle requests without model parameter', async () => {
    const response = await fetch(`${serverUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messages: [
          {
            role: 'user',
            content: 'What is the capital of France?',
          },
        ],
      }),
    });

    expect(response.status).toBe(200);
    const data: OpenAIResponse = await response.json();
    expect(data.model).toBe('claude-3-sonnet-20240229'); // Default model
  });
});