import { NextRequest } from 'next/server';
import { getDb } from '@/lib/db';
import { Tool } from '@/lib/db';
import { v4 as uuidv4 } from 'uuid';

function parseToolRow(row: Record<string, unknown>): Tool {
  return {
    ...row,
    input_schema: JSON.parse(row.input_schema as string),
    output_schema: JSON.parse(row.output_schema as string),
    tags: JSON.parse(row.tags as string),
    mcp_args: row.mcp_args ? JSON.parse(row.mcp_args as string) : null,
    is_mcp: Boolean(row.is_mcp),
    is_builtin: Boolean(row.is_builtin),
  } as Tool;
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const search = searchParams.get('search') || '';
  const category = searchParams.get('category') || '';

  const db = getDb();
  let query = 'SELECT * FROM tools WHERE 1=1';
  const params: string[] = [];

  if (search) {
    query += ` AND (name LIKE ? OR description LIKE ? OR tags LIKE ?)`;
    params.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }
  if (category) {
    query += ` AND category = ?`;
    params.push(category);
  }
  query += ' ORDER BY is_builtin DESC, created_at ASC';

  const rows = db.prepare(query).all(...params) as Record<string, unknown>[];
  return Response.json(rows.map(parseToolRow));
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  const {
    name, description, category, endpoint, auth_type,
    input_schema, output_schema, tags, is_mcp, mcp_command, mcp_args
  } = body;

  if (!name || !description || !category) {
    return Response.json({ error: 'name, description, category required' }, { status: 400 });
  }

  const db = getDb();
  const id = `tool-${uuidv4().slice(0, 8)}`;

  db.prepare(`
    INSERT INTO tools (id, name, description, category, endpoint, auth_type, input_schema, output_schema, tags, is_mcp, mcp_command, mcp_args)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id, name, description, category,
    endpoint || null,
    auth_type || 'none',
    JSON.stringify(input_schema || {}),
    JSON.stringify(output_schema || {}),
    JSON.stringify(Array.isArray(tags) ? tags : []),
    is_mcp ? 1 : 0,
    mcp_command || null,
    mcp_args ? JSON.stringify(mcp_args) : null,
  );

  const row = db.prepare('SELECT * FROM tools WHERE id = ?').get(id) as Record<string, unknown>;
  return Response.json(parseToolRow(row), { status: 201 });
}

export async function DELETE(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id');

  if (!id) return Response.json({ error: 'id required' }, { status: 400 });

  const db = getDb();
  const tool = db.prepare('SELECT is_builtin FROM tools WHERE id = ?').get(id) as { is_builtin: number } | undefined;

  if (!tool) return Response.json({ error: 'Tool not found' }, { status: 404 });
  if (tool.is_builtin) return Response.json({ error: 'Cannot delete built-in tools' }, { status: 403 });

  db.prepare('DELETE FROM tools WHERE id = ?').run(id);
  return Response.json({ success: true });
}
