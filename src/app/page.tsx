'use client';
import { useState, useRef, useEffect, useCallback } from 'react';
import AgentConfigPanel from '@/components/AgentConfigPanel';
import { AgentConfig } from '@/lib/db';

type Message = {
  role: 'user' | 'assistant';
  content: string;
  timestamp: Date;
};

const STAGE_LABELS: Record<string, string> = {
  discovery: '1. Discovery',
  pattern_selection: '2. Patterns',
  model_selection: '3. Model',
  tool_selection: '4. Tools',
  prompt_engineering: '5. Prompt',
  guardrails: '6. Guardrails',
  evaluation: '7. Evaluation',
  complete: '✓ Complete',
};

export default function BuilderPage() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [agentConfig, setAgentConfig] = useState<Partial<AgentConfig> | null>(null);
  const [showConfig, setShowConfig] = useState(false);
  const [savedAgentId, setSavedAgentId] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, []);

  useEffect(() => { scrollToBottom(); }, [messages, scrollToBottom]);

  const startSession = useCallback(async (userMessage?: string) => {
    setMessages([]);
    setAgentConfig(null);
    setSessionId(null);
    setSavedAgentId(null);
    setSaveStatus('idle');
    await sendMessage(userMessage || '', true);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    // Auto-start a session
    startSession();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const parseMarkdown = (text: string): string => {
    return text
      .replace(/^### (.+)$/gm, '<h3>$1</h3>')
      .replace(/^## (.+)$/gm, '<h2>$1</h2>')
      .replace(/^# (.+)$/gm, '<h1>$1</h1>')
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.+?)\*/g, '<em>$1</em>')
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/```[\w]*\n([\s\S]+?)```/g, '<pre><code>$1</code></pre>')
      .replace(/^\s*[-*+] (.+)$/gm, '<li>$1</li>')
      .replace(/(<li>[\s\S]+?<\/li>)/g, '<ul>$1</ul>')
      .replace(/^\d+\. (.+)$/gm, '<li>$1</li>')
      .replace(/\n\n/g, '</p><p>')
      .replace(/^(?!<[h|u|p|l|b|c])(.+)$/gm, '<p>$1</p>')
      .replace(/<p><\/p>/g, '');
  };

  const sendMessage = async (userMsg: string, createNew = false) => {
    if (loading) {
      abortRef.current?.abort();
      setLoading(false);
      return;
    }

    const msg = userMsg.trim();
    if (!msg && !createNew) return;

    setLoading(true);
    setInput('');

    if (msg) {
      setMessages(prev => [...prev, { role: 'user', content: msg, timestamp: new Date() }]);
    }

    const controller = new AbortController();
    abortRef.current = controller;

    let assistantMsg = '';
    const assistantIdx = messages.length + (msg ? 1 : 0);

    setMessages(prev => [...prev, { role: 'assistant', content: '', timestamp: new Date() }]);

    try {
      const res = await fetch('/api/builder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: createNew ? null : sessionId,
          message: msg,
          createNew,
        }),
        signal: controller.signal,
      });

      const reader = res.body?.getReader();
      const decoder = new TextDecoder();

      while (reader) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value);
        const lines = chunk.split('\n');

        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          try {
            const data = JSON.parse(line.slice(6));

            if (data.type === 'session') {
              setSessionId(data.sessionId);
            } else if (data.type === 'text') {
              assistantMsg += data.text;
              setMessages(prev => {
                const updated = [...prev];
                updated[assistantIdx] = { ...updated[assistantIdx], content: assistantMsg };
                return updated;
              });
            } else if (data.type === 'config_update' || data.type === 'done') {
              if (data.config) {
                setAgentConfig(data.config);
                if (data.config.stage && data.config.stage !== 'discovery') {
                  setShowConfig(true);
                }
              }
            }
          } catch { /* partial JSON */ }
        }
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setMessages(prev => {
          const updated = [...prev];
          updated[assistantIdx] = { ...updated[assistantIdx], content: 'Sorry, something went wrong. Please try again.' };
          return updated;
        });
      }
    } finally {
      setLoading(false);
      abortRef.current = null;
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage(input);
    }
  };

  const saveAgent = async () => {
    if (!agentConfig?.name) return;
    setSaveStatus('saving');

    const res = await fetch('/api/agents', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ config: agentConfig, sessionId }),
    });

    if (res.ok) {
      const agent = await res.json();
      setSavedAgentId(agent.id);
      setSaveStatus('saved');
      setTimeout(() => setSaveStatus('idle'), 3000);
    } else {
      setSaveStatus('idle');
    }
  };

  const stage = agentConfig?.stage || 'discovery';

  return (
    <div className="flex h-[calc(100vh-56px)]">
      {/* Chat Area */}
      <div className="flex flex-col flex-1 min-w-0">
        {/* Stage Progress Bar */}
        <div className="px-4 py-2 border-b flex items-center gap-2 overflow-x-auto" style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border)' }}>
          {Object.entries(STAGE_LABELS).map(([s, label]) => (
            <div
              key={s}
              className={`text-xs px-2 py-1 rounded whitespace-nowrap transition-all ${
                s === stage ? 'font-semibold text-white' :
                Object.keys(STAGE_LABELS).indexOf(s) < Object.keys(STAGE_LABELS).indexOf(stage)
                  ? 'text-green-400' : ''
              }`}
              style={{
                color: s === stage ? 'white' : undefined,
                background: s === stage ? 'var(--accent)' : 'transparent',
                opacity: Object.keys(STAGE_LABELS).indexOf(s) > Object.keys(STAGE_LABELS).indexOf(stage) ? 0.4 : 1,
              }}
            >
              {label}
            </div>
          ))}
          <div className="ml-auto flex items-center gap-2 flex-shrink-0">
            {agentConfig?.name && (
              <button
                onClick={saveAgent}
                disabled={saveStatus === 'saving'}
                className={`text-xs px-3 py-1 rounded-lg font-medium transition-all ${
                  saveStatus === 'saved' ? 'bg-green-500/20 text-green-400' : 'btn-primary'
                }`}
              >
                {saveStatus === 'saving' ? 'Saving...' : saveStatus === 'saved' ? '✓ Saved' : 'Save Agent'}
              </button>
            )}
            {savedAgentId && (
              <a href={`/agents`} className="text-xs text-blue-400 hover:text-blue-300">View →</a>
            )}
            <button
              onClick={() => startSession()}
              className="text-xs px-3 py-1 rounded-lg btn-secondary"
            >
              New Session
            </button>
          </div>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-4 py-6 space-y-6">
          {messages.length === 0 && (
            <div className="flex items-center justify-center h-full">
              <div className="text-center" style={{ color: 'var(--text-secondary)' }}>
                <div className="text-4xl mb-4">🧠</div>
                <h2 className="text-xl font-semibold text-white mb-2">AI Agent Builder</h2>
                <p className="text-sm max-w-md">Tell me what you want your agent to do and I&apos;ll guide you through building it — from architecture to deployment.</p>
              </div>
            </div>
          )}

          {messages.map((msg, i) => (
            <div key={i} className={`flex gap-3 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              {msg.role === 'assistant' && (
                <div className="w-8 h-8 rounded-full flex items-center justify-center text-sm flex-shrink-0 mt-0.5"
                  style={{ background: 'var(--accent)' }}>
                  🧠
                </div>
              )}
              <div
                className={`max-w-[75%] rounded-2xl px-4 py-3 text-sm ${
                  msg.role === 'user'
                    ? 'rounded-tr-sm text-white'
                    : 'rounded-tl-sm'
                }`}
                style={{
                  background: msg.role === 'user' ? 'var(--accent)' : 'var(--bg-secondary)',
                  border: msg.role === 'assistant' ? '1px solid var(--border)' : 'none',
                }}
              >
                {msg.role === 'assistant' ? (
                  msg.content ? (
                    <div
                      className="prose-chat"
                      dangerouslySetInnerHTML={{ __html: parseMarkdown(msg.content) }}
                    />
                  ) : (
                    <div className="flex items-center gap-2" style={{ color: 'var(--text-secondary)' }}>
                      <span className="animate-pulse">●</span>
                      <span className="animate-pulse" style={{ animationDelay: '0.2s' }}>●</span>
                      <span className="animate-pulse" style={{ animationDelay: '0.4s' }}>●</span>
                    </div>
                  )
                ) : (
                  <p className="whitespace-pre-wrap">{msg.content}</p>
                )}
              </div>
              {msg.role === 'user' && (
                <div className="w-8 h-8 rounded-full flex items-center justify-center text-sm flex-shrink-0 mt-0.5"
                  style={{ background: 'var(--bg-tertiary)', border: '1px solid var(--border)' }}>
                  👤
                </div>
              )}
            </div>
          ))}
          <div ref={messagesEndRef} />
        </div>

        {/* Suggested prompts */}
        {messages.length <= 2 && !loading && (
          <div className="px-4 pb-2 flex gap-2 flex-wrap">
            {[
              'Customer support agent for SaaS',
              'Research assistant with web search',
              'Code review and PR automation',
              'Data analysis pipeline',
            ].map(prompt => (
              <button
                key={prompt}
                onClick={() => sendMessage(prompt)}
                className="text-xs px-3 py-1.5 rounded-full border transition-colors hover:text-white"
                style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)', background: 'var(--bg-secondary)' }}
              >
                {prompt}
              </button>
            ))}
          </div>
        )}

        {/* Input */}
        <div className="px-4 pb-4 pt-2 border-t" style={{ borderColor: 'var(--border)' }}>
          <div className="flex gap-2 items-end rounded-xl p-2" style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border)' }}>
            <textarea
              ref={textareaRef}
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Describe what you want to build, or answer the AI's questions..."
              rows={1}
              className="flex-1 bg-transparent outline-none resize-none text-sm py-1 px-1"
              style={{
                color: 'var(--text-primary)',
                minHeight: '36px',
                maxHeight: '120px',
              }}
              onInput={e => {
                const el = e.currentTarget;
                el.style.height = 'auto';
                el.style.height = Math.min(el.scrollHeight, 120) + 'px';
              }}
              disabled={loading}
            />
            <button
              onClick={() => loading ? abortRef.current?.abort() : sendMessage(input)}
              className="flex-shrink-0 w-9 h-9 rounded-lg flex items-center justify-center transition-colors"
              style={{
                background: loading ? 'var(--error)' : input.trim() ? 'var(--accent)' : 'var(--bg-tertiary)',
                color: 'white',
              }}
            >
              {loading ? '■' : '↑'}
            </button>
          </div>
          <p className="text-center mt-1.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
            Powered by Claude Opus 4.6 with adaptive thinking
          </p>
        </div>
      </div>

      {/* Config Panel */}
      <div className={`border-l transition-all duration-300 ${showConfig ? 'w-96' : 'w-10'}`}
        style={{ borderColor: 'var(--border)', background: 'var(--bg-secondary)' }}>
        <button
          onClick={() => setShowConfig(!showConfig)}
          className="absolute top-20 right-0 z-10 w-10 h-10 flex items-center justify-center border-l border-t border-b rounded-l-lg transition-colors hover:bg-gray-700"
          style={{
            right: showConfig ? '383px' : '0',
            background: 'var(--bg-tertiary)',
            borderColor: 'var(--border)',
            color: 'var(--text-secondary)',
          }}
          title={showConfig ? 'Hide config' : 'Show config'}
        >
          {showConfig ? '→' : '←'}
        </button>

        {showConfig && agentConfig && (
          <div className="h-full overflow-y-auto">
            <AgentConfigPanel config={agentConfig} onSave={saveAgent} savedAgentId={savedAgentId} />
          </div>
        )}
        {showConfig && !agentConfig && (
          <div className="flex items-center justify-center h-full p-6 text-center" style={{ color: 'var(--text-secondary)' }}>
            <div>
              <p className="text-2xl mb-2">📋</p>
              <p className="text-sm">Your agent configuration will appear here as we design it together.</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
