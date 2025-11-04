import express from 'express';
import { createProxyMiddleware } from 'http-proxy-middleware';
import { z } from 'zod';

const app = express();
const PORT = process.env.PORT || 3000;
const TARGET_URL = process.env.TARGET_URL || 'http://localhost:43999';

// Anthropic request schema
const anthropicRequestSchema = z.object({
  model: z.string(),
  messages: z.array(z.object({
    role: z.enum(['user', 'assistant', 'system']),
    content: z.string()
  })),
  stream: z.boolean().optional().default(false),
  max_tokens: z.number().optional(),
  temperature: z.number().optional(),
  top_p: z.number().optional(),
  top_k: z.number().optional(),
  stop_sequences: z.array(z.string()).optional(),
  tools: z.array(z.object({
    type: z.literal('function'),
    function: z.object({
      name: z.string(),
      description: z.string().optional(),
      parameters: z.record(z.any())
    })
  })).optional(),
  tool_choice: z.union([
    z.literal('auto'),
    z.literal('none'),
    z.object({
      type: z.literal('function'),
      function: z.object({
        name: z.string()
      })
    })
  ]).optional()
});

// Custom response schema for streaming
interface CustomStreamResponse {
  id: string;
  modelId: string;
  choices: Array<{
    index: number;
    delta: {
      role?: string;
      content?: string;
      fullContent?: string;
      functionCall?: {
        name?: string;
        arguments?: string;
      };
    };
    finishReason: string | null;
  }>;
}

// Tool call response schema
interface ToolCallResponse {
  time: string;
  message: string;
  dataType: 'message';
  data: {
    message: null;
    text: null;
    finish: boolean;
    functionCall: {
      name: string;
      arguments: string;
    };
  };
  success: boolean;
}

// Middleware to convert Anthropic request to custom format
export const requestTransformer = (req: express.Request, res: express.Response, next: express.NextFunction) => {
  try {
    if (req.path === '/v1/messages' && req.method === 'POST') {
      const parsedRequest = anthropicRequestSchema.parse(req.body);
      
      // Convert to custom format
      const customRequest = {
        modelId: parsedRequest.model,
        messages: parsedRequest.messages,
        sessionId: `session-${Date.now()}`, // Generate a session ID
        stream: parsedRequest.stream,
        maxTokens: parsedRequest.max_tokens,
        temperature: parsedRequest.temperature,
        topP: parsedRequest.top_p,
        topK: parsedRequest.top_k,
        stopSequences: parsedRequest.stop_sequences,
        tools: parsedRequest.tools?.map(tool => ({
          name: tool.function.name,
          description: tool.function.description,
          parameters: tool.function.parameters
        })),
        toolChoice: parsedRequest.tool_choice
      };
      
      req.body = customRequest;
      req.url = '/api/model/chatCompletion'; // Rewrite URL
    }
    next();
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: 'Invalid request format', details: error.errors });
    } else {
      res.status(500).json({ error: 'Internal server error' });
    }
  }
};

// Middleware to convert custom response to Anthropic format
export const responseTransformer = (proxyRes: any, req: express.Request, res: express.Response) => {
  if (proxyRes.headers['content-type']?.includes('text/plain; charset=utf-8') || 
      proxyRes.headers['content-type']?.includes('application/json')) {
    
    let responseData = '';
    
    proxyRes.on('data', (chunk: Buffer) => {
      responseData += chunk.toString();
      
      // Handle streaming responses
      if (req.body?.stream) {
        // Split by newlines (for SSE format)
        const lines = responseData.split('\n');
        responseData = lines.pop() || ''; // Keep incomplete line for next chunk
        
        lines.forEach(line => {
          if (line.trim() === '' || line.trim() === 'data: [DONE]') {
            return;
          }
          
          try {
            if (line.startsWith('data: ')) {
              line = line.slice(6); // Remove 'data: ' prefix
            }
            
            const customResponse: CustomStreamResponse | ToolCallResponse = JSON.parse(line);
            
            let anthropicResponse;
            
            // Check if it's a tool call response
            if ('dataType' in customResponse && customResponse.dataType === 'message') {
              anthropicResponse = {
                id: `msg-${Date.now()}`,
                object: 'message',
                created: Math.floor(Date.now() / 1000),
                model: req.body?.modelId || 'unknown',
                choices: [
                  {
                    index: 0,
                    delta: {
                      content: '',
                      tool_calls: customResponse.data.functionCall ? [
                        {
                          type: 'function',
                          id: `call-${Date.now()}`,
                          function: {
                            name: customResponse.data.functionCall.name,
                            arguments: customResponse.data.functionCall.arguments
                          }
                        }
                      ] : undefined
                    },
                    finish_reason: customResponse.data.finish ? 'tool_calls' : null
                  }
                ]
              };
            } else if ('choices' in customResponse) {
              // Regular streaming response
              anthropicResponse = {
                id: customResponse.id,
                object: 'message',
                created: Math.floor(Date.now() / 1000),
                model: customResponse.modelId,
                choices: customResponse.choices.map(choice => ({
                  index: choice.index,
                  delta: {
                    role: choice.delta.role,
                    content: choice.delta.content,
                    tool_calls: choice.delta.functionCall ? [
                      {
                        type: 'function',
                        id: `call-${Date.now()}`,
                        function: {
                          name: choice.delta.functionCall.name,
                          arguments: choice.delta.functionCall.arguments
                        }
                      }
                    ] : undefined
                  },
                  finish_reason: choice.finishReason
                }))
              };
            } else {
              throw new Error('Unknown response format');
            }
            
            // Send the converted response
            res.write(`data: ${JSON.stringify(anthropicResponse)}\n\n`);
          } catch (error) {
            console.error('Error processing stream chunk:', error);
            // If we can't parse the chunk, just pass it through
            res.write(line + '\n');
          }
        });
      }
    });
    
    proxyRes.on('end', () => {
      if (!req.body?.stream) {
        // Non-streaming response
        try {
          const customResponse: CustomStreamResponse | ToolCallResponse = JSON.parse(responseData);
          
          let anthropicResponse;
          
          if ('dataType' in customResponse && customResponse.dataType === 'message') {
            // Tool call response
            anthropicResponse = {
              id: `msg-${Date.now()}`,
              object: 'message',
              created: Math.floor(Date.now() / 1000),
              model: req.body?.modelId || 'unknown',
              choices: [
                {
                  index: 0,
                  message: {
                    role: 'assistant',
                    content: '',
                    tool_calls: customResponse.data.functionCall ? [
                      {
                        type: 'function',
                        id: `call-${Date.now()}`,
                        function: {
                          name: customResponse.data.functionCall.name,
                          arguments: customResponse.data.functionCall.arguments
                        }
                      }
                    ] : undefined
                  },
                  finish_reason: customResponse.data.finish ? 'tool_calls' : null
                }
              ]
            };
          } else if ('choices' in customResponse) {
            // Regular response
            anthropicResponse = {
              id: customResponse.id,
              object: 'message',
              created: Math.floor(Date.now() / 1000),
              model: customResponse.modelId,
              choices: customResponse.choices.map(choice => ({
                index: choice.index,
                message: {
                  role: choice.delta.role || 'assistant',
                  content: choice.delta.fullContent || choice.delta.content || '',
                  tool_calls: choice.delta.functionCall ? [
                    {
                      type: 'function',
                      id: `call-${Date.now()}`,
                      function: {
                        name: choice.delta.functionCall.name,
                        arguments: choice.delta.functionCall.arguments
                      }
                    }
                  ] : undefined
                },
                finish_reason: choice.finishReason
              }))
            };
          } else {
            throw new Error('Unknown response format');
          }
          
          res.json(anthropicResponse);
        } catch (error) {
          console.error('Error processing response:', error);
          res.send(responseData);
        }
      } else {
        // End streaming response
        res.write('data: [DONE]\n\n');
        res.end();
      }
    });
    
    // Remove content-length header since we're modifying the response
    delete proxyRes.headers['content-length'];
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
  }
};

// Create proxy middleware
const proxy = createProxyMiddleware({
  target: TARGET_URL,
  changeOrigin: true,
  onProxyRes: responseTransformer,
  headers: {
    'X-Forwarded-For': 'proxy-server'
  }
});

// Apply middleware
app.use(express.json({ limit: '10mb' }));
app.use(requestTransformer);
app.use('/', proxy);

// Health check endpoint
app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Start server
app.listen(PORT, () => {
  console.log(`Proxy server running on http://localhost:${PORT}`);
  console.log(`Proxying to target: ${TARGET_URL}`);
});
