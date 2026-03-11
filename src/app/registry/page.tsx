'use client';
import { useState, useEffect } from 'react';
import { Tool } from '@/lib/db';

const CATEGORY_BADGES: Record<string, string> = {
  api: 'badge-blue',
  mcp: 'badge-purple',
  agent: 'badge-orange',
};

const CATEGORY_ICONS: Record<string, string> = {
  api: '🔌',
  mcp: '⚡',
  agent: '🤖',
};

type NewToolForm = {
  name: string;
  description: string;
  category: 'api' | 'mcp' | 'agent';
  endpoint: string;
  auth_type: string;
  tags: string;
  is_mcp: boolean;
  mcp_command: string;
  mcp_args: string;
  input_schema: string;
  output_schema: string;
};

export default function RegistryPage() {
  const [tools, setTools] = useState<Tool[]>([]);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [selectedTool, setSelectedTool] = useState<Tool | null>(null);
  const [form, setForm] = useState<NewToolForm>({
    name: '',
    description: '',
    category: 'api',
    endpoint: '',
    auth_type: 'api_key',
    tags: '',
    is_mcp: false,
    mcp_command: '',
    mcp_args: '',
    input_schema: '{}',
    output_schema: '{}',
  });
  const [submitting, setSubmitting] = useState(false);

  const fetchTools = async () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (search) params.set('search', search);
    if (category) params.set('category', category);
    const res = await fetch(`/api/registry?${params}`);
    const data = await res.json();
    setTools(data);
    setLoading(false);
  };

  useEffect(() => { fetchTools(); }, [search, category]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);

    let input_schema = {};
    let output_schema = {};
    try { input_schema = JSON.parse(form.input_schema); } catch { /* ignore */ }
    try { output_schema = JSON.parse(form.output_schema); } catch { /* ignore */ }

    const res = await fetch('/api/registry', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...form,
        tags: form.tags.split(',').map(t => t.trim()).filter(Boolean),
        mcp_args: form.mcp_args ? form.mcp_args.split(' ').filter(Boolean) : null,
        input_schema,
        output_schema,
      }),
    });

    if (res.ok) {
      setShowAdd(false);
      setForm({
        name: '', description: '', category: 'api', endpoint: '',
        auth_type: 'api_key', tags: '', is_mcp: false,
        mcp_command: '', mcp_args: '', input_schema: '{}', output_schema: '{}',
      });
      fetchTools();
    }
    setSubmitting(false);
  };

  const deleteTool = async (id: string) => {
    if (!confirm('Delete this tool?')) return;
    await fetch(`/api/registry?id=${id}`, { method: 'DELETE' });
    setSelectedTool(null);
    fetchTools();
  };

  const apiCount = tools.filter(t => t.category === 'api').length;
  const mcpCount = tools.filter(t => t.category === 'mcp').length;
  const agentCount = tools.filter(t => t.category === 'agent').length;

  return (
    <div className="max-w-7xl mx-auto px-4 py-6">
      {/* Header */}
      <div className="flex items-start justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-white mb-1">Tool Registry</h1>
          <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
            Browse and register APIs, MCP servers, and agent tools for use in your agents
          </p>
        </div>
        <button onClick={() => setShowAdd(true)} className="btn-primary text-sm">
          + Register Tool
        </button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-3 gap-4 mb-6">
        {[
          { label: 'REST APIs', count: apiCount, icon: '🔌', cat: 'api' },
          { label: 'MCP Servers', count: mcpCount, icon: '⚡', cat: 'mcp' },
          { label: 'Agent Tools', count: agentCount, icon: '🤖', cat: 'agent' },
        ].map(stat => (
          <button
            key={stat.cat}
            onClick={() => setCategory(category === stat.cat ? '' : stat.cat)}
            className="card p-4 text-left transition-all hover:border-[var(--accent)]"
            style={{ borderColor: category === stat.cat ? 'var(--accent)' : 'var(--border)' }}
          >
            <div className="flex items-center gap-3">
              <span className="text-2xl">{stat.icon}</span>
              <div>
                <p className="text-2xl font-bold text-white">{stat.count}</p>
                <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>{stat.label}</p>
              </div>
            </div>
          </button>
        ))}
      </div>

      {/* Search */}
      <div className="flex gap-3 mb-4">
        <input
          type="text"
          placeholder="Search tools..."
          value={search}
          onChange={e => setSearch(e.target.value)}
          className="input flex-1"
        />
        {category && (
          <button onClick={() => setCategory('')} className="btn-secondary text-sm">
            Clear filter
          </button>
        )}
      </div>

      {/* Main content */}
      <div className="flex gap-4">
        {/* Tool Grid */}
        <div className="flex-1">
          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="card p-4 animate-pulse">
                  <div className="h-4 rounded w-1/2 mb-2" style={{ background: 'var(--bg-tertiary)' }} />
                  <div className="h-3 rounded w-3/4" style={{ background: 'var(--bg-tertiary)' }} />
                </div>
              ))}
            </div>
          ) : tools.length === 0 ? (
            <div className="text-center py-16" style={{ color: 'var(--text-secondary)' }}>
              <p className="text-3xl mb-3">🔍</p>
              <p className="text-sm">No tools found. Try a different search or register a new tool.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {tools.map(tool => (
                <button
                  key={tool.id}
                  onClick={() => setSelectedTool(selectedTool?.id === tool.id ? null : tool)}
                  className="card p-4 text-left transition-all hover:border-[var(--accent)] cursor-pointer"
                  style={{ borderColor: selectedTool?.id === tool.id ? 'var(--accent)' : 'var(--border)' }}
                >
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div className="flex items-center gap-2">
                      <span className="text-lg">{CATEGORY_ICONS[tool.category]}</span>
                      <h3 className="font-semibold text-sm text-white">{tool.name}</h3>
                    </div>
                    <div className="flex items-center gap-1 flex-shrink-0">
                      <span className={CATEGORY_BADGES[tool.category] || 'badge-gray'}>
                        {tool.category.toUpperCase()}
                      </span>
                      {tool.is_builtin && <span className="badge-gray">built-in</span>}
                      {tool.is_mcp && <span className="badge-green">MCP</span>}
                    </div>
                  </div>
                  <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                    {tool.description}
                  </p>
                  {tool.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-2">
                      {tool.tags.slice(0, 4).map((tag: string) => (
                        <span key={tag} className="text-xs px-1.5 py-0.5 rounded" style={{ background: 'var(--bg-primary)', color: 'var(--text-secondary)' }}>
                          #{tag}
                        </span>
                      ))}
                    </div>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Detail Panel */}
        {selectedTool && (
          <div className="w-80 flex-shrink-0">
            <div className="card p-4 sticky top-4">
              <div className="flex items-start justify-between mb-3">
                <h3 className="font-semibold text-white">{selectedTool.name}</h3>
                <button onClick={() => setSelectedTool(null)} className="text-gray-500 hover:text-white text-lg leading-none">×</button>
              </div>

              <div className="flex gap-1 mb-3">
                <span className={CATEGORY_BADGES[selectedTool.category]}>{selectedTool.category.toUpperCase()}</span>
                {selectedTool.is_mcp && <span className="badge-green">MCP</span>}
                {selectedTool.auth_type !== 'none' && (
                  <span className="badge-orange">{selectedTool.auth_type}</span>
                )}
              </div>

              <p className="text-xs mb-4" style={{ color: 'var(--text-secondary)' }}>
                {selectedTool.description}
              </p>

              {selectedTool.endpoint && (
                <div className="mb-3">
                  <label className="text-xs font-medium uppercase tracking-wide mb-1 block" style={{ color: 'var(--text-secondary)' }}>Endpoint</label>
                  <code className="text-xs break-all" style={{ color: 'var(--accent)' }}>{selectedTool.endpoint}</code>
                </div>
              )}

              {selectedTool.is_mcp && selectedTool.mcp_command && (
                <div className="mb-3">
                  <label className="text-xs font-medium uppercase tracking-wide mb-1 block" style={{ color: 'var(--text-secondary)' }}>MCP Command</label>
                  <code className="text-xs" style={{ color: '#a78bfa' }}>
                    {selectedTool.mcp_command} {Array.isArray(selectedTool.mcp_args) ? selectedTool.mcp_args.join(' ') : ''}
                  </code>
                </div>
              )}

              <div className="mb-3">
                <label className="text-xs font-medium uppercase tracking-wide mb-1 block" style={{ color: 'var(--text-secondary)' }}>Input Schema</label>
                <pre className="text-xs p-2 rounded overflow-x-auto" style={{ background: 'var(--bg-primary)', color: 'var(--text-primary)' }}>
                  {JSON.stringify(selectedTool.input_schema, null, 2)}
                </pre>
              </div>

              <div className="mb-4">
                <label className="text-xs font-medium uppercase tracking-wide mb-1 block" style={{ color: 'var(--text-secondary)' }}>Tool ID</label>
                <code className="text-xs" style={{ color: 'var(--text-secondary)' }}>{selectedTool.id}</code>
              </div>

              {selectedTool.tags.length > 0 && (
                <div className="mb-4 flex flex-wrap gap-1">
                  {selectedTool.tags.map((tag: string) => (
                    <span key={tag} className="text-xs px-1.5 py-0.5 rounded" style={{ background: 'var(--bg-primary)', color: 'var(--text-secondary)' }}>
                      #{tag}
                    </span>
                  ))}
                </div>
              )}

              {!selectedTool.is_builtin && (
                <button
                  onClick={() => deleteTool(selectedTool.id)}
                  className="w-full py-2 rounded-lg text-xs font-medium text-red-400 border border-red-500/30 hover:bg-red-500/10 transition-colors"
                >
                  Delete Tool
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Add Tool Modal */}
      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.7)' }}>
          <div className="card w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-4 border-b" style={{ borderColor: 'var(--border)' }}>
              <h2 className="font-semibold text-white">Register New Tool</h2>
              <button onClick={() => setShowAdd(false)} className="text-gray-500 hover:text-white text-xl">×</button>
            </div>

            <form onSubmit={handleSubmit} className="p-4 space-y-4">
              <div>
                <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>Tool Name *</label>
                <input className="input" value={form.name} onChange={e => setForm({...form, name: e.target.value})} required placeholder="My Custom API" />
              </div>

              <div>
                <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>Description *</label>
                <textarea
                  className="input"
                  rows={2}
                  value={form.description}
                  onChange={e => setForm({...form, description: e.target.value})}
                  required
                  placeholder="What does this tool do?"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>Category *</label>
                  <select
                    className="input"
                    value={form.category}
                    onChange={e => {
                      const cat = e.target.value as 'api' | 'mcp' | 'agent';
                      setForm({...form, category: cat, is_mcp: cat === 'mcp'});
                    }}
                  >
                    <option value="api">REST API</option>
                    <option value="mcp">MCP Server</option>
                    <option value="agent">Agent Tool</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>Auth Type</label>
                  <select className="input" value={form.auth_type} onChange={e => setForm({...form, auth_type: e.target.value})}>
                    <option value="none">None</option>
                    <option value="api_key">API Key</option>
                    <option value="oauth">OAuth</option>
                    <option value="bearer">Bearer Token</option>
                    <option value="connection_string">Connection String</option>
                  </select>
                </div>
              </div>

              {form.category === 'api' && (
                <div>
                  <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>Endpoint URL</label>
                  <input className="input" value={form.endpoint} onChange={e => setForm({...form, endpoint: e.target.value})} placeholder="https://api.example.com/v1" />
                </div>
              )}

              {form.is_mcp && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>MCP Command</label>
                    <input className="input" value={form.mcp_command} onChange={e => setForm({...form, mcp_command: e.target.value})} placeholder="npx" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>MCP Args</label>
                    <input className="input" value={form.mcp_args} onChange={e => setForm({...form, mcp_args: e.target.value})} placeholder="-y @org/server" />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>Tags (comma separated)</label>
                <input className="input" value={form.tags} onChange={e => setForm({...form, tags: e.target.value})} placeholder="search, realtime, web" />
              </div>

              <div>
                <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>Input Schema (JSON)</label>
                <textarea
                  className="input font-mono text-xs"
                  rows={3}
                  value={form.input_schema}
                  onChange={e => setForm({...form, input_schema: e.target.value})}
                  placeholder='{"query": "string", "limit": "number?"}'
                />
              </div>

              <div>
                <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>Output Schema (JSON)</label>
                <textarea
                  className="input font-mono text-xs"
                  rows={3}
                  value={form.output_schema}
                  onChange={e => setForm({...form, output_schema: e.target.value})}
                  placeholder='{"results": "array", "total": "number"}'
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button type="button" onClick={() => setShowAdd(false)} className="btn-secondary flex-1">Cancel</button>
                <button type="submit" disabled={submitting} className="btn-primary flex-1">
                  {submitting ? 'Registering...' : 'Register Tool'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
