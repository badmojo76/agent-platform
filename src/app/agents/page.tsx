'use client';
import { useState, useEffect, useCallback } from 'react';
import { Agent } from '@/lib/db';
import Link from 'next/link';

type TestCase = {
  id: string;
  input: string;
  expected_behavior: string;
  evaluation_criteria: string[];
  category: string;
};

type EvalResult = {
  test_case_id: string;
  score: number;
  passed: boolean;
  feedback: string;
};

type Evaluation = {
  id: string;
  agent_id: string;
  test_cases: TestCase[];
  results: EvalResult[];
  overall_score: number | null;
  created_at: string;
};

export default function AgentsPage() {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedAgent, setSelectedAgent] = useState<Agent | null>(null);
  const [activeTab, setActiveTab] = useState<'overview' | 'prompt' | 'eval' | 'export'>('overview');
  const [evaluations, setEvaluations] = useState<Evaluation[]>([]);
  const [evalLoading, setEvalLoading] = useState(false);
  const [testResponses, setTestResponses] = useState<Record<string, string>>({});
  const [exportCode, setExportCode] = useState('');
  const [exportLoading, setExportLoading] = useState(false);
  const [exportLang, setExportLang] = useState<'python' | 'typescript'>('python');

  const fetchAgents = async () => {
    setLoading(true);
    const res = await fetch('/api/agents');
    setAgents(await res.json());
    setLoading(false);
  };

  const fetchEvals = useCallback(async (agentId: string) => {
    const res = await fetch(`/api/evaluate?agentId=${agentId}`);
    setEvaluations(await res.json());
  }, []);

  useEffect(() => { fetchAgents(); }, []);

  useEffect(() => {
    if (selectedAgent && activeTab === 'eval') {
      fetchEvals(selectedAgent.id);
    }
  }, [selectedAgent, activeTab, fetchEvals]);

  const deleteAgent = async (id: string) => {
    if (!confirm('Delete this agent?')) return;
    await fetch(`/api/agents?id=${id}`, { method: 'DELETE' });
    setSelectedAgent(null);
    fetchAgents();
  };

  const generateTests = async () => {
    if (!selectedAgent) return;
    setEvalLoading(true);
    const res = await fetch('/api/evaluate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ agentId: selectedAgent.id, action: 'generate_tests' }),
    });
    const data = await res.json();
    if (data.evalId) {
      await fetchEvals(selectedAgent.id);
    }
    setEvalLoading(false);
  };

  const runEval = async (evalId: string, testCases: TestCase[]) => {
    if (!selectedAgent) return;
    setEvalLoading(true);
    const responses = testCases.map(tc => testResponses[tc.id] || '');
    const res = await fetch('/api/evaluate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        agentId: selectedAgent.id,
        action: 'run_eval',
        evalId,
        responses,
      }),
    });
    await res.json();
    await fetchEvals(selectedAgent.id);
    setEvalLoading(false);
  };

  const generateCode = async () => {
    if (!selectedAgent) return;
    setExportLoading(true);
    setExportCode('');

    const res = await fetch('/api/evaluate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ agentId: selectedAgent.id, action: 'export_code', language: exportLang }),
    });

    const reader = res.body?.getReader();
    const decoder = new TextDecoder();

    let code = '';
    while (reader) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = decoder.decode(value);
      for (const line of chunk.split('\n')) {
        if (!line.startsWith('data: ')) continue;
        try {
          const data = JSON.parse(line.slice(6));
          if (data.text) {
            code += data.text;
            setExportCode(code);
          }
        } catch { /* ignore */ }
      }
    }
    setExportLoading(false);
  };

  const MODEL_LABELS: Record<string, string> = {
    'claude-opus-4-6': 'Opus 4.6',
    'claude-sonnet-4-6': 'Sonnet 4.6',
    'claude-haiku-4-5': 'Haiku 4.5',
  };

  return (
    <div className="flex h-[calc(100vh-56px)]">
      {/* Sidebar */}
      <div className="w-72 flex-shrink-0 border-r overflow-y-auto" style={{ borderColor: 'var(--border)', background: 'var(--bg-secondary)' }}>
        <div className="p-4 border-b" style={{ borderColor: 'var(--border)' }}>
          <h2 className="font-semibold text-white text-sm">My Agents</h2>
          <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
            {agents.length} agent{agents.length !== 1 ? 's' : ''} created
          </p>
        </div>

        {loading ? (
          <div className="p-4 space-y-3">
            {[1, 2, 3].map(i => (
              <div key={i} className="animate-pulse rounded-lg p-3" style={{ background: 'var(--bg-primary)' }}>
                <div className="h-4 rounded w-2/3 mb-1" style={{ background: 'var(--bg-tertiary)' }} />
                <div className="h-3 rounded w-1/2" style={{ background: 'var(--bg-tertiary)' }} />
              </div>
            ))}
          </div>
        ) : agents.length === 0 ? (
          <div className="p-6 text-center" style={{ color: 'var(--text-secondary)' }}>
            <p className="text-2xl mb-2">🤖</p>
            <p className="text-xs">No agents yet. Use the Builder to create one!</p>
            <Link href="/" className="btn-primary text-xs mt-3 inline-block">Go to Builder →</Link>
          </div>
        ) : (
          <div className="p-2 space-y-1">
            {agents.map(agent => (
              <button
                key={agent.id}
                onClick={() => { setSelectedAgent(agent); setActiveTab('overview'); setExportCode(''); }}
                className="w-full text-left p-3 rounded-lg transition-colors"
                style={{
                  background: selectedAgent?.id === agent.id ? 'var(--bg-tertiary)' : 'transparent',
                  borderLeft: selectedAgent?.id === agent.id ? '2px solid var(--accent)' : '2px solid transparent',
                }}
              >
                <div className="font-medium text-sm text-white">{agent.name}</div>
                <div className="text-xs mt-0.5 flex items-center gap-2" style={{ color: 'var(--text-secondary)' }}>
                  <span>{MODEL_LABELS[agent.model] || agent.model}</span>
                  <span>•</span>
                  <span>{(agent.patterns || []).length} pattern{(agent.patterns || []).length !== 1 ? 's' : ''}</span>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Detail Panel */}
      {selectedAgent ? (
        <div className="flex-1 flex flex-col min-w-0">
          {/* Agent Header */}
          <div className="px-6 py-4 border-b flex items-start justify-between" style={{ borderColor: 'var(--border)', background: 'var(--bg-secondary)' }}>
            <div>
              <h1 className="text-lg font-bold text-white">{selectedAgent.name}</h1>
              {selectedAgent.description && (
                <p className="text-sm mt-0.5" style={{ color: 'var(--text-secondary)' }}>{selectedAgent.description}</p>
              )}
            </div>
            <div className="flex gap-2">
              <button onClick={() => deleteAgent(selectedAgent.id)} className="text-xs px-3 py-1.5 rounded-lg text-red-400 border border-red-500/30 hover:bg-red-500/10">
                Delete
              </button>
            </div>
          </div>

          {/* Tabs */}
          <div className="flex border-b px-4" style={{ borderColor: 'var(--border)' }}>
            {(['overview', 'prompt', 'eval', 'export'] as const).map(tab => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`py-3 px-4 text-sm font-medium capitalize transition-colors border-b-2 -mb-px ${
                  activeTab === tab ? 'border-[var(--accent)] text-white' : 'border-transparent'
                }`}
                style={{ color: activeTab === tab ? 'white' : 'var(--text-secondary)' }}
              >
                {tab === 'eval' ? 'Evaluation' : tab === 'export' ? 'Export Code' : tab.charAt(0).toUpperCase() + tab.slice(1)}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-6">
            {activeTab === 'overview' && (
              <div className="space-y-6 max-w-2xl">
                <InfoSection title="Use Case">
                  <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
                    {selectedAgent.use_case || 'Not specified'}
                  </p>
                </InfoSection>

                <InfoSection title="Model">
                  <div className="flex items-center gap-2">
                    <span className="badge-purple">{MODEL_LABELS[selectedAgent.model] || selectedAgent.model}</span>
                  </div>
                </InfoSection>

                {selectedAgent.patterns?.length > 0 && (
                  <InfoSection title="Agentic Patterns">
                    <div className="space-y-2">
                      {selectedAgent.patterns.map((p, i) => (
                        <div key={i} className="p-3 rounded-lg" style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border)' }}>
                          <div className="font-medium text-sm text-white mb-1">{p.name}</div>
                          <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>{p.rationale}</p>
                        </div>
                      ))}
                    </div>
                  </InfoSection>
                )}

                {selectedAgent.tools?.length > 0 && (
                  <InfoSection title="Tools">
                    <div className="flex flex-wrap gap-2">
                      {selectedAgent.tools.map((t: string) => (
                        <span key={t} className="badge-gray text-sm">{t}</span>
                      ))}
                    </div>
                  </InfoSection>
                )}

                {selectedAgent.guardrails?.length > 0 && (
                  <InfoSection title="Guardrails">
                    <div className="space-y-2">
                      {selectedAgent.guardrails.map((g, i) => (
                        <div key={i} className="p-3 rounded-lg" style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border)' }}>
                          <div className="flex items-center gap-2 mb-1">
                            <span className="badge-orange capitalize">{g.type.replace(/_/g, ' ')}</span>
                          </div>
                          <p className="text-sm text-white mb-1">{g.description}</p>
                          <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>{g.implementation}</p>
                        </div>
                      ))}
                    </div>
                  </InfoSection>
                )}
              </div>
            )}

            {activeTab === 'prompt' && (
              <div className="max-w-2xl">
                {selectedAgent.system_prompt ? (
                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <h3 className="font-semibold text-white">System Prompt</h3>
                      <button
                        onClick={() => navigator.clipboard.writeText(selectedAgent.system_prompt || '')}
                        className="btn-secondary text-xs"
                      >
                        Copy
                      </button>
                    </div>
                    <pre
                      className="text-sm p-4 rounded-xl overflow-x-auto whitespace-pre-wrap"
                      style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}
                    >
                      {selectedAgent.system_prompt}
                    </pre>
                  </div>
                ) : (
                  <div className="text-center py-16" style={{ color: 'var(--text-secondary)' }}>
                    <p className="text-3xl mb-3">✍️</p>
                    <p>No system prompt configured.</p>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'eval' && (
              <div className="max-w-3xl space-y-6">
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold text-white">Evaluation</h3>
                  <button
                    onClick={generateTests}
                    disabled={evalLoading}
                    className="btn-primary text-sm"
                  >
                    {evalLoading ? 'Generating...' : '+ Generate Test Cases'}
                  </button>
                </div>

                {selectedAgent.evaluation_criteria?.length > 0 && (
                  <div className="p-4 rounded-xl" style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border)' }}>
                    <h4 className="text-xs font-semibold uppercase tracking-wider mb-2" style={{ color: 'var(--text-secondary)' }}>Criteria</h4>
                    <div className="flex flex-wrap gap-2">
                      {selectedAgent.evaluation_criteria.map((c, i) => (
                        <span key={i} className="badge-blue">{c.name} ({c.metric})</span>
                      ))}
                    </div>
                  </div>
                )}

                {evaluations.map(evaluation => (
                  <div key={evaluation.id} className="p-4 rounded-xl space-y-4" style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border)' }}>
                    <div className="flex items-center justify-between">
                      <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                        {new Date(evaluation.created_at).toLocaleString()} — {evaluation.test_cases.length} test cases
                      </div>
                      {evaluation.overall_score !== null && (
                        <div className="text-xl font-bold" style={{ color: evaluation.overall_score >= 70 ? 'var(--success)' : evaluation.overall_score >= 50 ? 'var(--warning)' : 'var(--error)' }}>
                          {Math.round(evaluation.overall_score)}%
                        </div>
                      )}
                    </div>

                    {evaluation.test_cases.map((tc, i) => {
                      const result = evaluation.results.find(r => r.test_case_id === tc.id);
                      return (
                        <div key={tc.id} className="p-3 rounded-lg" style={{ background: 'var(--bg-primary)' }}>
                          <div className="flex items-start justify-between gap-3 mb-2">
                            <div>
                              <span className={`badge ${tc.category === 'happy_path' ? 'badge-green' : tc.category === 'adversarial' ? 'badge-orange' : 'badge-gray'} mb-1`}>
                                {tc.category}
                              </span>
                              <p className="text-sm text-white mt-1">{tc.input}</p>
                            </div>
                            {result && (
                              <div className="flex-shrink-0 text-right">
                                <div className="text-lg font-bold" style={{ color: result.score >= 70 ? 'var(--success)' : 'var(--warning)' }}>
                                  {result.score}
                                </div>
                                <div className="text-xs" style={{ color: result.passed ? 'var(--success)' : 'var(--error)' }}>
                                  {result.passed ? '✓ Pass' : '✗ Fail'}
                                </div>
                              </div>
                            )}
                          </div>
                          <p className="text-xs mb-2" style={{ color: 'var(--text-secondary)' }}>
                            Expected: {tc.expected_behavior}
                          </p>
                          {!result && (
                            <textarea
                              placeholder="Paste agent response here to score..."
                              value={testResponses[tc.id] || ''}
                              onChange={e => setTestResponses(prev => ({ ...prev, [tc.id]: e.target.value }))}
                              className="input text-xs"
                              rows={2}
                            />
                          )}
                          {result?.feedback && (
                            <p className="text-xs mt-2 p-2 rounded" style={{ background: 'var(--bg-secondary)', color: 'var(--text-secondary)' }}>
                              {result.feedback}
                            </p>
                          )}
                        </div>
                      );
                    })}

                    {evaluation.results.length === 0 && (
                      <button
                        onClick={() => runEval(evaluation.id, evaluation.test_cases)}
                        disabled={evalLoading}
                        className="w-full btn-primary text-sm"
                      >
                        {evalLoading ? 'Scoring...' : 'Score Responses'}
                      </button>
                    )}
                  </div>
                ))}

                {evaluations.length === 0 && !evalLoading && (
                  <div className="text-center py-12" style={{ color: 'var(--text-secondary)' }}>
                    <p className="text-3xl mb-3">📊</p>
                    <p className="text-sm">Generate test cases to evaluate your agent&apos;s performance</p>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'export' && (
              <div className="max-w-3xl space-y-4">
                <div className="flex items-center gap-3">
                  <h3 className="font-semibold text-white">Export Code</h3>
                  <div className="flex rounded-lg overflow-hidden border" style={{ borderColor: 'var(--border)' }}>
                    {(['python', 'typescript'] as const).map(lang => (
                      <button
                        key={lang}
                        onClick={() => setExportLang(lang)}
                        className="px-3 py-1.5 text-xs font-medium transition-colors"
                        style={{
                          background: exportLang === lang ? 'var(--accent)' : 'var(--bg-secondary)',
                          color: exportLang === lang ? 'white' : 'var(--text-secondary)',
                        }}
                      >
                        {lang === 'python' ? '🐍 Python' : '🔷 TypeScript'}
                      </button>
                    ))}
                  </div>
                  <button
                    onClick={generateCode}
                    disabled={exportLoading}
                    className="btn-primary text-sm"
                  >
                    {exportLoading ? 'Generating...' : 'Generate Code'}
                  </button>
                  {exportCode && (
                    <button onClick={() => navigator.clipboard.writeText(exportCode)} className="btn-secondary text-sm">
                      Copy
                    </button>
                  )}
                </div>

                {exportCode ? (
                  <pre
                    className="text-xs p-4 rounded-xl overflow-auto"
                    style={{
                      background: 'var(--bg-secondary)',
                      border: '1px solid var(--border)',
                      color: 'var(--text-primary)',
                      maxHeight: 'calc(100vh - 300px)',
                      fontFamily: 'monospace',
                    }}
                  >
                    {exportCode}
                  </pre>
                ) : (
                  <div className="text-center py-16" style={{ color: 'var(--text-secondary)' }}>
                    <p className="text-3xl mb-3">💻</p>
                    <p className="text-sm">Generate a complete {exportLang === 'python' ? 'Python' : 'TypeScript'} implementation of your agent</p>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="flex-1 flex items-center justify-center" style={{ color: 'var(--text-secondary)' }}>
          <div className="text-center">
            <p className="text-4xl mb-4">👈</p>
            <p className="text-sm">Select an agent to view details</p>
          </div>
        </div>
      )}
    </div>
  );
}

function InfoSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h4 className="text-xs font-semibold uppercase tracking-wider mb-2" style={{ color: 'var(--text-secondary)' }}>
        {title}
      </h4>
      {children}
    </div>
  );
}
