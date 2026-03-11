import { NextRequest } from 'next/server';
import Anthropic from '@anthropic-ai/sdk';
import { getDb } from '@/lib/db';
import { BUILDER_SYSTEM_PROMPT } from '@/lib/builder-prompts';
import { AgentConfig, BuilderStage } from '@/lib/db';
import { v4 as uuidv4 } from 'uuid';

const client = new Anthropic();

const BUILDER_TOOLS: Anthropic.Tool[] = [
  {
    name: 'update_agent_config',
    description: 'Update the agent configuration being built. Call this as you gather information from the user to incrementally build up the agent config. Always update the stage to reflect the current progress.',
    input_schema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Agent name' },
        description: { type: 'string', description: 'Brief agent description' },
        use_case: { type: 'string', description: 'Detailed use case description' },
        patterns: {
          type: 'array',
          description: 'Recommended agentic patterns',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              description: { type: 'string' },
              rationale: { type: 'string', description: 'Why this pattern fits the use case' }
            },
            required: ['name', 'description', 'rationale']
          }
        },
        model: {
          type: 'string',
          enum: ['claude-opus-4-6', 'claude-sonnet-4-6', 'claude-haiku-4-5'],
          description: 'Recommended Claude model'
        },
        model_reasoning: { type: 'string', description: 'Why this model was chosen' },
        system_prompt: { type: 'string', description: 'The crafted system prompt for the agent' },
        guardrails: {
          type: 'array',
          description: 'Safety and quality guardrails',
          items: {
            type: 'object',
            properties: {
              type: { type: 'string', enum: ['content_filter', 'scope_limit', 'rate_limit', 'human_approval', 'output_validation', 'input_validation', 'topic_restriction'] },
              description: { type: 'string' },
              implementation: { type: 'string', description: 'How to implement this guardrail' }
            },
            required: ['type', 'description', 'implementation']
          }
        },
        tools: {
          type: 'array',
          description: 'Tool IDs from the registry that this agent needs',
          items: { type: 'string' }
        },
        evaluation_criteria: {
          type: 'array',
          description: 'How to evaluate agent performance',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              description: { type: 'string' },
              metric: { type: 'string', description: 'How to measure: accuracy, relevance, completeness, safety, latency, etc.' }
            },
            required: ['name', 'description', 'metric']
          }
        },
        stage: {
          type: 'string',
          enum: ['discovery', 'pattern_selection', 'model_selection', 'tool_selection', 'prompt_engineering', 'guardrails', 'evaluation', 'complete'],
          description: 'Current stage of the builder conversation'
        }
      }
    }
  }
];

export async function POST(req: NextRequest) {
  const { sessionId, message, createNew } = await req.json();

  const db = getDb();

  // Create or load session
  let sid = sessionId;
  if (!sid || createNew) {
    sid = uuidv4();
    db.prepare(`
      INSERT INTO sessions (id, messages, agent_config)
      VALUES (?, '[]', NULL)
    `).run(sid);
  }

  const sessionRow = db.prepare('SELECT * FROM sessions WHERE id = ?').get(sid) as {
    id: string; messages: string; agent_config: string | null;
  } | undefined;

  if (!sessionRow) {
    return new Response(JSON.stringify({ error: 'Session not found' }), { status: 404 });
  }

  const messages: Anthropic.MessageParam[] = JSON.parse(sessionRow.messages);
  const currentConfig: Partial<AgentConfig> = sessionRow.agent_config
    ? JSON.parse(sessionRow.agent_config)
    : { stage: 'discovery' as BuilderStage };

  // Add user message
  if (message) {
    messages.push({ role: 'user', content: message });
  }

  // Build context about available tools
  const tools = db.prepare('SELECT id, name, description, category, tags FROM tools').all() as Array<{
    id: string; name: string; description: string; category: string; tags: string;
  }>;
  const toolsContext = tools.map(t => `- ${t.id}: ${t.name} (${t.category}) - ${t.description}`).join('\n');

  const systemWithTools = `${BUILDER_SYSTEM_PROMPT}

## Available Tools in Registry
The following tools are available in the tool registry. When discussing tools, reference them by their ID:
${toolsContext}

## Current Agent Config State
${JSON.stringify(currentConfig, null, 2)}`;

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      try {
        // Send session ID first
        controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: 'session', sessionId: sid })}\n\n`));

        let updatedConfig = { ...currentConfig };
        let assistantText = '';

        const apiStream = client.messages.stream({
          model: 'claude-opus-4-6',
          max_tokens: 8000,
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          thinking: { type: 'enabled', budget_tokens: 5000 } as any,
          system: systemWithTools,
          tools: BUILDER_TOOLS,
          messages,
        });

        for await (const event of apiStream) {
          if (event.type === 'content_block_delta') {
            if (event.delta.type === 'text_delta') {
              assistantText += event.delta.text;
              controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: 'text', text: event.delta.text })}\n\n`));
            }
          }
        }

        const finalMessage = await apiStream.finalMessage();

        // Process tool calls
        for (const block of finalMessage.content) {
          if (block.type === 'tool_use' && block.name === 'update_agent_config') {
            const updates = block.input as Partial<AgentConfig>;
            updatedConfig = { ...updatedConfig, ...updates };
            controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: 'config_update', config: updatedConfig })}\n\n`));
          }
        }

        // Build assistant message content (text only, no thinking blocks for storage)
        const assistantContent = finalMessage.content
          .filter(b => b.type === 'text' || b.type === 'tool_use')
          .map(b => {
            if (b.type === 'text') return { type: 'text', text: b.text };
            return b;
          });

        // If no text but tool calls, extract text from tool use context
        if (!assistantText && assistantContent.length === 0) {
          assistantContent.push({ type: 'text', text: '' });
        }

        // Update session in DB - store simplified messages for history
        const newMessages: Anthropic.MessageParam[] = [
          ...messages,
          { role: 'assistant', content: assistantContent as Anthropic.ContentBlock[] },
        ];

        // Handle tool results if needed (for the tool call to update config)
        const toolUseBlocks = finalMessage.content.filter(b => b.type === 'tool_use');
        let finalMessages = newMessages;
        if (toolUseBlocks.length > 0) {
          const toolResults: Anthropic.ToolResultBlockParam[] = toolUseBlocks
            .filter(b => b.type === 'tool_use')
            .map(b => ({
              type: 'tool_result' as const,
              tool_use_id: (b as Anthropic.ToolUseBlock).id,
              content: 'Configuration updated successfully',
            }));
          finalMessages = [
            ...newMessages,
            { role: 'user', content: toolResults },
          ];
        }

        db.prepare(`
          UPDATE sessions SET messages = ?, agent_config = ?, updated_at = datetime('now') WHERE id = ?
        `).run(JSON.stringify(finalMessages), JSON.stringify(updatedConfig), sid);

        controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: 'done', config: updatedConfig })}\n\n`));
        controller.close();
      } catch (error) {
        const msg = error instanceof Error ? error.message : 'Unknown error';
        controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: 'error', error: msg })}\n\n`));
        controller.close();
      }
    }
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
    },
  });
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const sessionId = searchParams.get('sessionId');

  if (!sessionId) {
    return Response.json({ error: 'sessionId required' }, { status: 400 });
  }

  const db = getDb();
  const session = db.prepare('SELECT * FROM sessions WHERE id = ?').get(sessionId) as {
    id: string; messages: string; agent_config: string | null; created_at: string;
  } | undefined;

  if (!session) {
    return Response.json({ error: 'Session not found' }, { status: 404 });
  }

  return Response.json({
    sessionId: session.id,
    config: session.agent_config ? JSON.parse(session.agent_config) : null,
    createdAt: session.created_at,
  });
}
