import { NextRequest } from 'next/server';
import { getDb } from '@/lib/db';
import { AgentConfig } from '@/lib/db';
import { v4 as uuidv4 } from 'uuid';

function parseAgentRow(row: Record<string, unknown>) {
  return {
    ...row,
    patterns: JSON.parse(row.patterns as string),
    guardrails: JSON.parse(row.guardrails as string),
    tools: JSON.parse(row.tools as string),
    evaluation_criteria: JSON.parse(row.evaluation_criteria as string),
  };
}

export async function GET() {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM agents ORDER BY created_at DESC').all() as Record<string, unknown>[];
  return Response.json(rows.map(parseAgentRow));
}

export async function POST(req: NextRequest) {
  const body: { config: AgentConfig; sessionId?: string } = await req.json();
  const { config, sessionId } = body;

  if (!config?.name) {
    return Response.json({ error: 'Agent name required' }, { status: 400 });
  }

  const db = getDb();
  const id = uuidv4();

  db.prepare(`
    INSERT INTO agents (id, name, description, use_case, patterns, model, system_prompt, guardrails, tools, evaluation_criteria)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    config.name,
    config.description || '',
    config.use_case || '',
    JSON.stringify(config.patterns || []),
    config.model || 'claude-opus-4-6',
    config.system_prompt || '',
    JSON.stringify(config.guardrails || []),
    JSON.stringify(config.tools || []),
    JSON.stringify(config.evaluation_criteria || []),
  );

  // Mark session as saved if provided
  if (sessionId) {
    db.prepare('UPDATE sessions SET agent_config = ? WHERE id = ?').run(
      JSON.stringify({ ...config, saved_agent_id: id }), sessionId
    );
  }

  const row = db.prepare('SELECT * FROM agents WHERE id = ?').get(id) as Record<string, unknown>;
  return Response.json(parseAgentRow(row), { status: 201 });
}

export async function PUT(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id');
  if (!id) return Response.json({ error: 'id required' }, { status: 400 });

  const body = await req.json();
  const db = getDb();

  db.prepare(`
    UPDATE agents SET
      name = COALESCE(?, name),
      description = COALESCE(?, description),
      use_case = COALESCE(?, use_case),
      patterns = COALESCE(?, patterns),
      model = COALESCE(?, model),
      system_prompt = COALESCE(?, system_prompt),
      guardrails = COALESCE(?, guardrails),
      tools = COALESCE(?, tools),
      evaluation_criteria = COALESCE(?, evaluation_criteria),
      updated_at = datetime('now')
    WHERE id = ?
  `).run(
    body.name || null,
    body.description || null,
    body.use_case || null,
    body.patterns ? JSON.stringify(body.patterns) : null,
    body.model || null,
    body.system_prompt || null,
    body.guardrails ? JSON.stringify(body.guardrails) : null,
    body.tools ? JSON.stringify(body.tools) : null,
    body.evaluation_criteria ? JSON.stringify(body.evaluation_criteria) : null,
    id,
  );

  const row = db.prepare('SELECT * FROM agents WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!row) return Response.json({ error: 'Agent not found' }, { status: 404 });

  return Response.json(parseAgentRow(row));
}

export async function DELETE(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id');
  if (!id) return Response.json({ error: 'id required' }, { status: 400 });

  const db = getDb();
  db.prepare('DELETE FROM agents WHERE id = ?').run(id);
  return Response.json({ success: true });
}
