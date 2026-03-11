'use client';
import { AgentConfig, AgentPattern, Guardrail, EvalCriteria } from '@/lib/db';
import { useState } from 'react';

const MODEL_BADGES: Record<string, { label: string; color: string }> = {
  'claude-opus-4-6': { label: 'Opus 4.6', color: 'badge-purple' },
  'claude-sonnet-4-6': { label: 'Sonnet 4.6', color: 'badge-blue' },
  'claude-haiku-4-5': { label: 'Haiku 4.5', color: 'badge-green' },
};

const PATTERN_ICONS: Record<string, string> = {
  'RAG': '📚',
  'Tool Use': '🔧',
  'Multi-Agent': '🕸️',
  'Supervisory': '👁️',
  'Task List': '📋',
  'Reflection': '🪞',
  'Human-in-the-Loop': '🤝',
};

type Props = {
  config: Partial<AgentConfig>;
  onSave?: () => void;
  savedAgentId?: string | null;
};

export default function AgentConfigPanel({ config, onSave, savedAgentId }: Props) {
  const [activeTab, setActiveTab] = useState<'overview' | 'prompt' | 'guardrails' | 'eval'>('overview');
  const [copyStatus, setCopyStatus] = useState('');

  const modelInfo = config.model ? MODEL_BADGES[config.model] : null;

  const copyPrompt = () => {
    if (config.system_prompt) {
      navigator.clipboard.writeText(config.system_prompt);
      setCopyStatus('Copied!');
      setTimeout(() => setCopyStatus(''), 2000);
    }
  };

  const stageProgress = config.stage
    ? ['discovery', 'pattern_selection', 'model_selection', 'tool_selection', 'prompt_engineering', 'guardrails', 'evaluation', 'complete'].indexOf(config.stage) + 1
    : 1;
  const totalStages = 8;
  const progressPct = Math.round((stageProgress / totalStages) * 100);

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="p-4 border-b" style={{ borderColor: 'var(--border)' }}>
        <div className="flex items-start justify-between mb-2">
          <div>
            <h3 className="font-semibold text-white text-sm">
              {config.name || 'Untitled Agent'}
            </h3>
            {config.description && (
              <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                {config.description}
              </p>
            )}
          </div>
          {modelInfo && (
            <span className={modelInfo.color}>{modelInfo.label}</span>
          )}
        </div>

        {/* Progress bar */}
        <div className="mt-3">
          <div className="flex justify-between text-xs mb-1" style={{ color: 'var(--text-secondary)' }}>
            <span>Build progress</span>
            <span>{progressPct}%</span>
          </div>
          <div className="h-1.5 rounded-full overflow-hidden" style={{ background: 'var(--bg-primary)' }}>
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{ width: `${progressPct}%`, background: 'var(--accent)' }}
            />
          </div>
        </div>

        {config.stage === 'complete' && onSave && (
          <button
            onClick={onSave}
            className="w-full mt-3 btn-primary text-sm py-2 rounded-lg"
          >
            {savedAgentId ? '✓ Saved to My Agents' : 'Save Agent →'}
          </button>
        )}
      </div>

      {/* Tabs */}
      <div className="flex border-b" style={{ borderColor: 'var(--border)' }}>
        {(['overview', 'prompt', 'guardrails', 'eval'] as const).map(tab => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`flex-1 py-2 text-xs font-medium capitalize transition-colors ${
              activeTab === tab ? 'text-white border-b-2 border-[var(--accent)]' : ''
            }`}
            style={{
              color: activeTab === tab ? 'white' : 'var(--text-secondary)',
            }}
          >
            {tab === 'eval' ? 'Eval' : tab}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">

        {activeTab === 'overview' && (
          <>
            {/* Use Case */}
            {config.use_case && (
              <Section title="Use Case">
                <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                  {config.use_case}
                </p>
              </Section>
            )}

            {/* Patterns */}
            {config.patterns && config.patterns.length > 0 && (
              <Section title="Agentic Patterns">
                <div className="space-y-2">
                  {config.patterns.map((p: AgentPattern, i: number) => (
                    <div key={i} className="p-2.5 rounded-lg" style={{ background: 'var(--bg-primary)' }}>
                      <div className="flex items-center gap-2 mb-1">
                        <span>{PATTERN_ICONS[p.name] || '🔄'}</span>
                        <span className="text-xs font-semibold text-white">{p.name}</span>
                      </div>
                      <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>{p.rationale}</p>
                    </div>
                  ))}
                </div>
              </Section>
            )}

            {/* Model */}
            {config.model && (
              <Section title="Model">
                <div className="p-2.5 rounded-lg" style={{ background: 'var(--bg-primary)' }}>
                  <div className="flex items-center gap-2 mb-1">
                    <span className={modelInfo?.color || 'badge-gray'}>{modelInfo?.label || config.model}</span>
                  </div>
                  {config.model_reasoning && (
                    <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>{config.model_reasoning}</p>
                  )}
                </div>
              </Section>
            )}

            {/* Tools */}
            {config.tools && config.tools.length > 0 && (
              <Section title="Tools">
                <div className="flex flex-wrap gap-1.5">
                  {config.tools.map((t: string) => (
                    <span key={t} className="badge-gray text-xs">{t}</span>
                  ))}
                </div>
              </Section>
            )}
          </>
        )}

        {activeTab === 'prompt' && (
          <>
            {config.system_prompt ? (
              <Section title="System Prompt">
                <div className="relative">
                  <pre
                    className="text-xs p-3 rounded-lg whitespace-pre-wrap overflow-x-auto"
                    style={{ background: 'var(--bg-primary)', color: 'var(--text-primary)', maxHeight: '400px', overflowY: 'auto' }}
                  >
                    {config.system_prompt}
                  </pre>
                  <button
                    onClick={copyPrompt}
                    className="absolute top-2 right-2 text-xs px-2 py-1 rounded btn-secondary"
                  >
                    {copyStatus || 'Copy'}
                  </button>
                </div>
              </Section>
            ) : (
              <EmptyState icon="✍️" text="System prompt will be crafted during the prompt engineering stage" />
            )}
          </>
        )}

        {activeTab === 'guardrails' && (
          <>
            {config.guardrails && config.guardrails.length > 0 ? (
              <Section title="Guardrails">
                <div className="space-y-2">
                  {config.guardrails.map((g: Guardrail, i: number) => (
                    <div key={i} className="p-2.5 rounded-lg" style={{ background: 'var(--bg-primary)' }}>
                      <div className="flex items-center gap-2 mb-1">
                        <span className="badge-orange capitalize">{g.type.replace(/_/g, ' ')}</span>
                      </div>
                      <p className="text-xs font-medium text-white mb-1">{g.description}</p>
                      <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>{g.implementation}</p>
                    </div>
                  ))}
                </div>
              </Section>
            ) : (
              <EmptyState icon="🛡️" text="Guardrails will be defined during the guardrails stage" />
            )}
          </>
        )}

        {activeTab === 'eval' && (
          <>
            {config.evaluation_criteria && config.evaluation_criteria.length > 0 ? (
              <Section title="Evaluation Criteria">
                <div className="space-y-2">
                  {config.evaluation_criteria.map((e: EvalCriteria, i: number) => (
                    <div key={i} className="p-2.5 rounded-lg" style={{ background: 'var(--bg-primary)' }}>
                      <p className="text-xs font-semibold text-white mb-1">{e.name}</p>
                      <p className="text-xs mb-1" style={{ color: 'var(--text-secondary)' }}>{e.description}</p>
                      <span className="badge-blue">{e.metric}</span>
                    </div>
                  ))}
                </div>
              </Section>
            ) : (
              <EmptyState icon="📊" text="Evaluation criteria will be set during the evaluation stage" />
            )}

            {savedAgentId && (
              <a
                href={`/agents#${savedAgentId}`}
                className="flex items-center justify-center gap-2 w-full py-2.5 rounded-lg text-sm font-medium text-blue-400 border border-blue-500/30 hover:bg-blue-500/10 transition-colors"
              >
                Run Evaluation →
              </a>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h4 className="text-xs font-semibold uppercase tracking-wider mb-2" style={{ color: 'var(--text-secondary)' }}>
        {title}
      </h4>
      {children}
    </div>
  );
}

function EmptyState({ icon, text }: { icon: string; text: string }) {
  return (
    <div className="text-center py-8" style={{ color: 'var(--text-secondary)' }}>
      <div className="text-2xl mb-2">{icon}</div>
      <p className="text-xs">{text}</p>
    </div>
  );
}
