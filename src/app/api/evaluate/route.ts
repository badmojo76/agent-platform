import { NextRequest } from 'next/server';
import Anthropic from '@anthropic-ai/sdk';
import { getDb } from '@/lib/db';
import { EVALUATION_SYSTEM_PROMPT, CODE_GENERATION_PROMPTS } from '@/lib/builder-prompts';
import { v4 as uuidv4 } from 'uuid';

const client = new Anthropic();

export async function POST(req: NextRequest) {
  const { agentId, action } = await req.json();

  if (!agentId) return Response.json({ error: 'agentId required' }, { status: 400 });

  const db = getDb();
  const agentRow = db.prepare('SELECT * FROM agents WHERE id = ?').get(agentId) as Record<string, unknown> | undefined;
  if (!agentRow) return Response.json({ error: 'Agent not found' }, { status: 404 });

  const agent = {
    ...agentRow,
    patterns: JSON.parse(agentRow.patterns as string),
    guardrails: JSON.parse(agentRow.guardrails as string),
    tools: JSON.parse(agentRow.tools as string),
    evaluation_criteria: JSON.parse(agentRow.evaluation_criteria as string),
  } as Record<string, unknown> & {
    name: string;
    system_prompt: string;
    patterns: unknown[];
    guardrails: unknown[];
    tools: unknown[];
    evaluation_criteria: unknown[];
  };

  if (action === 'generate_tests') {
    // Generate test cases using Claude
    const response = await client.messages.create({
      model: 'claude-opus-4-6',
      max_tokens: 4096,
      system: EVALUATION_SYSTEM_PROMPT,
      messages: [{
        role: 'user',
        content: `Generate 8-10 diverse test cases for this agent:

${JSON.stringify(agent, null, 2)}

Return a JSON object with this structure:
{
  "test_cases": [
    {
      "id": "tc-1",
      "input": "user message",
      "expected_behavior": "what the agent should do",
      "evaluation_criteria": ["criterion 1", "criterion 2"],
      "category": "happy_path|edge_case|error_handling|adversarial|format"
    }
  ]
}`
      }]
    });

    const text = response.content.find(b => b.type === 'text')?.text || '';
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return Response.json({ error: 'Failed to generate test cases' }, { status: 500 });

    const { test_cases } = JSON.parse(jsonMatch[0]);
    const evalId = uuidv4();

    db.prepare(`
      INSERT INTO evaluations (id, agent_id, test_cases, results)
      VALUES (?, ?, ?, '[]')
    `).run(evalId, agentId, JSON.stringify(test_cases));

    return Response.json({ evalId, test_cases });
  }

  if (action === 'run_eval') {
    const { evalId, responses } = await req.json();

    const evalRow = db.prepare('SELECT * FROM evaluations WHERE id = ? AND agent_id = ?')
      .get(evalId, agentId) as { test_cases: string } | undefined;
    if (!evalRow) return Response.json({ error: 'Evaluation not found' }, { status: 404 });

    const testCases = JSON.parse(evalRow.test_cases);

    const scoreResponse = await client.messages.create({
      model: 'claude-opus-4-6',
      max_tokens: 4096,
      system: EVALUATION_SYSTEM_PROMPT,
      messages: [{
        role: 'user',
        content: `Score these agent responses against the test cases.

Agent: ${agent.name}
System Prompt: ${agent.system_prompt}

Test cases and responses:
${JSON.stringify(testCases.map((tc: Record<string, unknown>, i: number) => ({
  ...tc,
  actual_response: responses[i]
})), null, 2)}

Return JSON:
{
  "results": [
    {
      "test_case_id": "tc-1",
      "score": 85,
      "passed": true,
      "feedback": "specific feedback",
      "criteria_scores": {"criterion": score}
    }
  ],
  "overall_score": 82,
  "summary": "brief summary of agent performance"
}`
      }]
    });

    const scoreText = scoreResponse.content.find(b => b.type === 'text')?.text || '';
    const scoreJson = scoreText.match(/\{[\s\S]*\}/);
    if (!scoreJson) return Response.json({ error: 'Failed to score' }, { status: 500 });

    const { results, overall_score, summary } = JSON.parse(scoreJson[0]);

    db.prepare(`
      UPDATE evaluations SET results = ?, overall_score = ? WHERE id = ?
    `).run(JSON.stringify(results), overall_score, evalId);

    return Response.json({ results, overall_score, summary });
  }

  if (action === 'export_code') {
    const { language = 'python' } = await req.json();

    const promptFn = language === 'typescript'
      ? CODE_GENERATION_PROMPTS.typescript
      : CODE_GENERATION_PROMPTS.python;

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        const apiStream = client.messages.stream({
          model: 'claude-opus-4-6',
          max_tokens: 8192,
          messages: [{ role: 'user', content: promptFn(agent) }]
        });

        for await (const event of apiStream) {
          if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
            controller.enqueue(encoder.encode(`data: ${JSON.stringify({ text: event.delta.text })}\n\n`));
          }
        }
        controller.enqueue(encoder.encode(`data: ${JSON.stringify({ done: true })}\n\n`));
        controller.close();
      }
    });

    return new Response(stream, {
      headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' }
    });
  }

  return Response.json({ error: 'Unknown action' }, { status: 400 });
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const agentId = searchParams.get('agentId');

  if (!agentId) return Response.json({ error: 'agentId required' }, { status: 400 });

  const db = getDb();
  const evals = db.prepare('SELECT * FROM evaluations WHERE agent_id = ? ORDER BY created_at DESC')
    .all(agentId) as Record<string, unknown>[];

  return Response.json(evals.map(e => ({
    ...e,
    test_cases: JSON.parse(e.test_cases as string),
    results: JSON.parse(e.results as string),
  })));
}
