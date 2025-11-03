import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { BunWebSocketHandler, type WSClient } from "@claude-agent-kit/bun-websocket";
import {
  SimpleClaudeAgentSDKClient,
  SessionManager,
  Session,
  type SessionSDKOptions,
  type SDKMessage,
  type SDKUserMessage,
} from "@claude-agent-kit/server";
import {
  handlePingEndpoint
} from "./endpoints";

// OpenAI Chat Completions API types
interface OpenAIMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

interface OpenAIRequest {
  model?: string;
  messages: OpenAIMessage[];
  temperature?: number;
  max_tokens?: number;
  top_p?: number;
  frequency_penalty?: number;
  presence_penalty?: number;
  stop?: string | string[];
  stream?: boolean;
}

interface OpenAIResponseChoice {
  index: number;
  message: OpenAIMessage;
  finish_reason: string | null;
}

interface OpenAIUsage {
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
}

interface OpenAIResponse {
  id: string;
  object: string;
  created: number;
  model: string;
  usage: OpenAIUsage;
  choices: OpenAIResponseChoice[];
}

const sdkClient = new SimpleClaudeAgentSDKClient();

const defaultOptions: SessionSDKOptions = {
  cwd: path.join(process.cwd(), "agent"),
  thinkingLevel: "default_on",
};

try {
  const promptPath = path.join(process.cwd(), "agent", "CLAUDE.MD");
  if (fs.existsSync(promptPath)) {
    const prompt = fs.readFileSync(promptPath, "utf-8");
    if (prompt.trim().length > 0) {
      defaultOptions.appendSystemPrompt = prompt;
    }
  }
} catch (error) {
  console.warn("Failed to load default agent prompt:", error);
}

const wsHandler = new BunWebSocketHandler(sdkClient, defaultOptions);
const sessionManager = new SessionManager();

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

// Export server configuration for testing
export const serverConfig = {
  port: 3000,
  idleTimeout: 120,

  websocket: {
    open(ws: WSClient) {
      wsHandler.onOpen(ws);
    },

    message(ws: WSClient, message: string) {
      wsHandler.onMessage(ws, message);
    },

    close(ws: WSClient, code: number, message: string) {
      console.log("Bun WebSocket connection closing", { code, message });
      wsHandler.onClose(ws);
    },

    error(_ws: WSClient, error: Error) {
      console.error("Bun WebSocket error:", error);
    }
  },

  async fetch(req: Request, server: any) {
    const url = new URL(req.url);

    if (req.method === 'OPTIONS') {
      return new Response(null, { headers: corsHeaders });
    }

    if (url.pathname === '/ws') {
      const upgraded = server.upgrade(req, { data: { sessionId: '' } });
      if (!upgraded) {
        return new Response('WebSocket upgrade failed', { status: 400 });
      }
      return;
    }

    if (url.pathname === '/') {
      const file = Bun.file('./client/index.html');
      return new Response(file, {
        headers: {
          'Content-Type': 'text/html',
        },
      });
    }

    if (url.pathname.startsWith('/client/') && url.pathname.endsWith('.css')) {
      const filePath = `.${url.pathname}`;
      const file = Bun.file(filePath);

      if (await file.exists()) {
        try {
          const cssContent = await file.text();

          const postcss = require('postcss');
          const tailwindcss = require('@tailwindcss/postcss');
          const autoprefixer = require('autoprefixer');

          const result = await postcss([
            tailwindcss(),
            autoprefixer,
          ]).process(cssContent, {
            from: filePath,
            to: undefined
          });

          return new Response(result.css, {
            headers: {
              'Content-Type': 'text/css',
            },
          });
        } catch (error) {
          console.error('CSS processing error:', error);
          return new Response('CSS processing failed', { status: 500 });
        }
      }
    }

    if (url.pathname.startsWith('/client/') && (url.pathname.endsWith('.tsx') || url.pathname.endsWith('.ts'))) {
      const filePath = `.${url.pathname}`;
      const file = Bun.file(filePath);

      if (await file.exists()) {
        try {
          const transpiled = await Bun.build({
            entrypoints: [filePath],
            target: 'browser',
            format: 'esm',
          });

          if (transpiled.success) {
            const jsCode = await transpiled.outputs[0].text();
            return new Response(jsCode, {
              headers: {
                'Content-Type': 'application/javascript',
              },
            });
          }
        } catch (error) {
          console.error('Transpilation error:', error);
          return new Response('Transpilation failed', { status: 500 });
        }
      }
    }

    if (url.pathname === '/api/ping' && req.method === 'GET') {
      return handlePingEndpoint(req);
    }

    if (url.pathname === '/api/chat' && req.method === 'POST') {
      return new Response(JSON.stringify({
        error: 'Please use WebSocket connection at /ws for chat'
      }), {
        status: 400,
        headers: {
          'Content-Type': 'application/json',
          ...corsHeaders,
        },
      });
    }

    // OpenAI Chat Completions API endpoint
    if (url.pathname === '/v1/chat/completions' && req.method === 'POST') {
      try {
        const openAIRequest: OpenAIRequest = await req.json();
        
        // Validate request
        if (!openAIRequest.messages || !Array.isArray(openAIRequest.messages)) {
          return new Response(JSON.stringify({
            error: {
              message: 'Missing required parameter: messages',
              type: 'invalid_request_error',
              param: null,
              code: null
            }
          }), {
            status: 400,
            headers: {
              'Content-Type': 'application/json',
              ...corsHeaders,
            },
          });
        }
        
        // Create a temporary session for this request
        const session = new Session(sdkClient);
        sessionManager.sessions.push(session);
        
        // Convert OpenAI messages to Anthropic format
        // For simplicity, we'll use only the last user message
        const lastUserMessage = openAIRequest.messages
          .filter(msg => msg.role === 'user')
          .pop();
        
        if (!lastUserMessage) {
          return new Response(JSON.stringify({
            error: {
              message: 'No user message found in request',
              type: 'invalid_request_error',
              param: null,
              code: null
            }
          }), {
            status: 400,
            headers: {
              'Content-Type': 'application/json',
              ...corsHeaders,
            },
          });
        }
        
        // Send message to session
        await session.send(lastUserMessage.content, undefined);
        
        // Wait for response
        const responsePromise = new Promise<OpenAIResponse>((resolve) => {
          const interval = setInterval(() => {
            if (session.messages.length > 1) {
              clearInterval(interval);
              
              // Get the assistant's response
              const assistantMessage = session.messages.find(
                msg => msg.type === 'assistant'
              ) as SDKMessage;
              
              if (assistantMessage) {
                // Convert Anthropic response to OpenAI format
                const openAIResponse: OpenAIResponse = {
                  id: `chatcmpl-${randomUUID()}`,
                  object: 'chat.completion',
                  created: Math.floor(Date.now() / 1000),
                  model: openAIRequest.model || 'claude-3-sonnet-20240229',
                  usage: {
                    prompt_tokens: lastUserMessage.content.length,
                    completion_tokens: assistantMessage.message.content.length,
                    total_tokens: lastUserMessage.content.length + assistantMessage.message.content.length
                  },
                  choices: [
                    {
                      index: 0,
                      message: {
                        role: 'assistant',
                        content: assistantMessage.message.content
                      },
                      finish_reason: 'stop'
                    }
                  ]
                };
                
                resolve(openAIResponse);
              } else {
                resolve({
                  id: `chatcmpl-${randomUUID()}`,
                  object: 'chat.completion',
                  created: Math.floor(Date.now() / 1000),
                  model: openAIRequest.model || 'claude-3-sonnet-20240229',
                  usage: {
                    prompt_tokens: lastUserMessage.content.length,
                    completion_tokens: 0,
                    total_tokens: lastUserMessage.content.length
                  },
                  choices: [
                    {
                      index: 0,
                      message: {
                        role: 'assistant',
                        content: 'No response received from assistant'
                      },
                      finish_reason: 'error'
                    }
                  ]
                });
              }
            }
          }, 100);
          
          // Timeout after 30 seconds
          setTimeout(() => {
            clearInterval(interval);
            resolve({
              id: `chatcmpl-${randomUUID()}`,
              object: 'chat.completion',
              created: Math.floor(Date.now() / 1000),
              model: openAIRequest.model || 'claude-3-sonnet-20240229',
              usage: {
                prompt_tokens: lastUserMessage.content.length,
                completion_tokens: 0,
                total_tokens: lastUserMessage.content.length
              },
              choices: [
                {
                  index: 0,
                  message: {
                    role: 'assistant',
                    content: 'Request timed out'
                  },
                  finish_reason: 'timeout'
                }
              ]
            });
          }, 30000);
        });
        
        const openAIResponse = await responsePromise;
        
        return new Response(JSON.stringify(openAIResponse), {
          status: 200,
          headers: {
            'Content-Type': 'application/json',
            ...corsHeaders,
          },
        });
        
      } catch (error) {
        console.error('Error handling OpenAI API request:', error);
        return new Response(JSON.stringify({
          error: {
            message: 'An error occurred while processing the request',
            type: 'server_error',
            param: null,
            code: null
          }
        }), {
          status: 500,
          headers: {
            'Content-Type': 'application/json',
            ...corsHeaders,
          },
        });
      }
    }

    return new Response('Not Found', { status: 404 });
  },
};

// Export a function to start the server with custom port
export const startServer = (port: number = 3000) => {
  const server = Bun.serve({ ...serverConfig, port });
  return server;
};

// Start server only when this file is run directly
if (import.meta.main) {
  const server = startServer();
  
  console.log(`Server running at http://localhost:${server.port}`);
  console.log(`WebSocket endpoint available at ws://localhost:${server.port}/ws`);
  console.log(`OpenAI API endpoint available at http://localhost:${server.port}/v1/chat/completions`);
  console.log(`Visit http://localhost:${server.port} to view the chat interface`);
}
