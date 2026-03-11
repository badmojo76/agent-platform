import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';

const DB_PATH = process.env.DATABASE_PATH || './data/agent-platform.db';

let db: Database.Database | null = null;

export function getDb(): Database.Database {
  if (db) return db;

  const dir = path.dirname(DB_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  db = new Database(DB_PATH);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  initSchema(db);
  seedDefaultTools(db);
  return db;
}

function initSchema(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      messages TEXT NOT NULL DEFAULT '[]',
      agent_config TEXT
    );

    CREATE TABLE IF NOT EXISTS agents (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT,
      use_case TEXT,
      patterns TEXT NOT NULL DEFAULT '[]',
      model TEXT NOT NULL DEFAULT 'claude-opus-4-6',
      system_prompt TEXT,
      guardrails TEXT NOT NULL DEFAULT '[]',
      tools TEXT NOT NULL DEFAULT '[]',
      evaluation_criteria TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS tools (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'api',
      endpoint TEXT,
      auth_type TEXT DEFAULT 'none',
      input_schema TEXT NOT NULL DEFAULT '{}',
      output_schema TEXT NOT NULL DEFAULT '{}',
      tags TEXT NOT NULL DEFAULT '[]',
      is_mcp INTEGER NOT NULL DEFAULT 0,
      mcp_command TEXT,
      mcp_args TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      is_builtin INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS evaluations (
      id TEXT PRIMARY KEY,
      agent_id TEXT NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
      test_cases TEXT NOT NULL DEFAULT '[]',
      results TEXT NOT NULL DEFAULT '[]',
      overall_score REAL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
}

function seedDefaultTools(db: Database.Database) {
  const count = (db.prepare('SELECT COUNT(*) as c FROM tools WHERE is_builtin = 1').get() as { c: number }).c;
  if (count > 0) return;

  const insert = db.prepare(`
    INSERT INTO tools (id, name, description, category, endpoint, auth_type, input_schema, output_schema, tags, is_mcp, mcp_command, mcp_args, is_builtin)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
  `);

  const defaultTools = [
    {
      id: 'tool-web-search',
      name: 'Web Search',
      description: 'Search the web for real-time information using a search engine API',
      category: 'api',
      endpoint: 'https://api.search.example.com/v1/search',
      auth_type: 'api_key',
      input_schema: JSON.stringify({ query: 'string', num_results: 'number?' }),
      output_schema: JSON.stringify({ results: 'array<{title, url, snippet}>' }),
      tags: JSON.stringify(['search', 'web', 'real-time']),
      is_mcp: 0, mcp_command: null, mcp_args: null,
    },
    {
      id: 'tool-web-fetch',
      name: 'Web Fetch / Scraper',
      description: 'Fetch and parse content from any URL',
      category: 'api',
      endpoint: 'https://api.webfetch.example.com/v1/fetch',
      auth_type: 'api_key',
      input_schema: JSON.stringify({ url: 'string', format: 'html|markdown|text' }),
      output_schema: JSON.stringify({ content: 'string', title: 'string' }),
      tags: JSON.stringify(['web', 'scraping', 'fetch']),
      is_mcp: 0, mcp_command: null, mcp_args: null,
    },
    {
      id: 'tool-postgres-mcp',
      name: 'PostgreSQL MCP',
      description: 'Query PostgreSQL databases via Model Context Protocol',
      category: 'mcp',
      endpoint: null,
      auth_type: 'connection_string',
      input_schema: JSON.stringify({ query: 'string' }),
      output_schema: JSON.stringify({ rows: 'array', columns: 'array' }),
      tags: JSON.stringify(['database', 'sql', 'postgresql']),
      is_mcp: 1, mcp_command: 'npx', mcp_args: JSON.stringify(['-y', '@modelcontextprotocol/server-postgres']),
    },
    {
      id: 'tool-filesystem-mcp',
      name: 'Filesystem MCP',
      description: 'Read and write files on the local filesystem',
      category: 'mcp',
      endpoint: null,
      auth_type: 'none',
      input_schema: JSON.stringify({ path: 'string', operation: 'read|write|list' }),
      output_schema: JSON.stringify({ content: 'string', files: 'array?' }),
      tags: JSON.stringify(['files', 'filesystem', 'storage']),
      is_mcp: 1, mcp_command: 'npx', mcp_args: JSON.stringify(['-y', '@modelcontextprotocol/server-filesystem']),
    },
    {
      id: 'tool-github-mcp',
      name: 'GitHub MCP',
      description: 'Interact with GitHub repositories, issues, PRs via MCP',
      category: 'mcp',
      endpoint: null,
      auth_type: 'oauth',
      input_schema: JSON.stringify({ repo: 'string', operation: 'string' }),
      output_schema: JSON.stringify({ result: 'object' }),
      tags: JSON.stringify(['github', 'git', 'code', 'issues']),
      is_mcp: 1, mcp_command: 'npx', mcp_args: JSON.stringify(['-y', '@modelcontextprotocol/server-github']),
    },
    {
      id: 'tool-slack-api',
      name: 'Slack API',
      description: 'Send messages and interact with Slack workspaces',
      category: 'api',
      endpoint: 'https://slack.com/api',
      auth_type: 'oauth',
      input_schema: JSON.stringify({ channel: 'string', message: 'string' }),
      output_schema: JSON.stringify({ ok: 'boolean', ts: 'string' }),
      tags: JSON.stringify(['slack', 'messaging', 'notifications']),
      is_mcp: 0, mcp_command: null, mcp_args: null,
    },
    {
      id: 'tool-openapi-generic',
      name: 'OpenAPI / REST API',
      description: 'Call any REST API with an OpenAPI specification',
      category: 'api',
      endpoint: null,
      auth_type: 'configurable',
      input_schema: JSON.stringify({ endpoint: 'string', method: 'string', body: 'object?' }),
      output_schema: JSON.stringify({ status: 'number', data: 'object' }),
      tags: JSON.stringify(['rest', 'api', 'http', 'generic']),
      is_mcp: 0, mcp_command: null, mcp_args: null,
    },
    {
      id: 'tool-vector-db',
      name: 'Vector Database (RAG)',
      description: 'Store and retrieve embeddings for RAG (retrieval-augmented generation)',
      category: 'api',
      endpoint: null,
      auth_type: 'api_key',
      input_schema: JSON.stringify({ query: 'string', collection: 'string', top_k: 'number?' }),
      output_schema: JSON.stringify({ documents: 'array<{content, score, metadata}>' }),
      tags: JSON.stringify(['rag', 'vector', 'embeddings', 'search', 'knowledge-base']),
      is_mcp: 0, mcp_command: null, mcp_args: null,
    },
    {
      id: 'tool-email-api',
      name: 'Email API',
      description: 'Send emails via SMTP or transactional email services',
      category: 'api',
      endpoint: 'https://api.sendgrid.com/v3/mail/send',
      auth_type: 'api_key',
      input_schema: JSON.stringify({ to: 'string', subject: 'string', body: 'string' }),
      output_schema: JSON.stringify({ message_id: 'string', status: 'string' }),
      tags: JSON.stringify(['email', 'notifications', 'sendgrid']),
      is_mcp: 0, mcp_command: null, mcp_args: null,
    },
    {
      id: 'tool-playwright-mcp',
      name: 'Browser Automation (Playwright MCP)',
      description: 'Automate web browsers for testing and scraping via Playwright MCP',
      category: 'mcp',
      endpoint: null,
      auth_type: 'none',
      input_schema: JSON.stringify({ url: 'string', action: 'string' }),
      output_schema: JSON.stringify({ screenshot: 'string?', content: 'string?' }),
      tags: JSON.stringify(['browser', 'automation', 'playwright', 'scraping', 'testing']),
      is_mcp: 1, mcp_command: 'npx', mcp_args: JSON.stringify(['@playwright/mcp@latest']),
    },
    {
      id: 'tool-code-execution',
      name: 'Code Execution (Sandboxed)',
      description: 'Run Python code in a secure sandbox for data analysis and computation',
      category: 'agent',
      endpoint: null,
      auth_type: 'none',
      input_schema: JSON.stringify({ code: 'string', language: 'python' }),
      output_schema: JSON.stringify({ stdout: 'string', stderr: 'string', files: 'array?' }),
      tags: JSON.stringify(['code', 'python', 'computation', 'analysis']),
      is_mcp: 0, mcp_command: null, mcp_args: null,
    },
    {
      id: 'tool-sub-agent',
      name: 'Sub-Agent / Specialist',
      description: 'Delegate tasks to a specialized sub-agent with its own tools and instructions',
      category: 'agent',
      endpoint: null,
      auth_type: 'none',
      input_schema: JSON.stringify({ task: 'string', context: 'string?' }),
      output_schema: JSON.stringify({ result: 'string', artifacts: 'array?' }),
      tags: JSON.stringify(['agent', 'delegation', 'multi-agent', 'specialist']),
      is_mcp: 0, mcp_command: null, mcp_args: null,
    },
  ];

  const insertMany = db.transaction(() => {
    for (const tool of defaultTools) {
      insert.run(
        tool.id, tool.name, tool.description, tool.category,
        tool.endpoint, tool.auth_type, tool.input_schema, tool.output_schema,
        tool.tags, tool.is_mcp, tool.mcp_command, tool.mcp_args
      );
    }
  });
  insertMany();
}

export type Session = {
  id: string;
  created_at: string;
  updated_at: string;
  messages: ChatMessage[];
  agent_config: AgentConfig | null;
};

export type ChatMessage = {
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
};

export type AgentConfig = {
  name: string;
  description: string;
  use_case: string;
  patterns: AgentPattern[];
  model: string;
  model_reasoning: string;
  system_prompt: string;
  guardrails: Guardrail[];
  tools: string[];
  evaluation_criteria: EvalCriteria[];
  stage: BuilderStage;
};

export type AgentPattern = {
  name: string;
  description: string;
  rationale: string;
};

export type Guardrail = {
  type: string;
  description: string;
  implementation: string;
};

export type EvalCriteria = {
  name: string;
  description: string;
  metric: string;
};

export type BuilderStage =
  | 'discovery'
  | 'pattern_selection'
  | 'model_selection'
  | 'tool_selection'
  | 'prompt_engineering'
  | 'guardrails'
  | 'evaluation'
  | 'complete';

export type Tool = {
  id: string;
  name: string;
  description: string;
  category: 'api' | 'mcp' | 'agent';
  endpoint: string | null;
  auth_type: string;
  input_schema: Record<string, unknown>;
  output_schema: Record<string, unknown>;
  tags: string[];
  is_mcp: boolean;
  mcp_command: string | null;
  mcp_args: string[] | null;
  created_at: string;
  is_builtin: boolean;
};

export type Agent = {
  id: string;
  name: string;
  description: string | null;
  use_case: string | null;
  patterns: AgentPattern[];
  model: string;
  system_prompt: string | null;
  guardrails: Guardrail[];
  tools: string[];
  evaluation_criteria: EvalCriteria[];
  created_at: string;
  updated_at: string;
};
