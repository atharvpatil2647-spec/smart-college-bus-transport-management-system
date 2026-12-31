import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Bot, MessageSquare, RotateCcw, Send, Sparkles, X } from 'lucide-react';
import { getSessionToken } from '../lib/api.ts';
import type { AuthUser } from '../types.ts';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
}

interface GeminiChatbotProps {
  user: AuthUser | null;
}

const GUEST_PROMPTS = [
  'Show all 20 college bus routes',
  'Bus 12 Hamidwada stops and fees',
  'How to pay bus fee via PhonePe UPI?',
  'Which courses are available in registration?',
];

const STUDENT_PROMPTS = [
  'What is my assigned bus and stop timing?',
  'Explain 50% one semester fee payment',
  'How do I submit my PhonePe UTR number?',
  'Show all stops on my bus route',
];

const DRIVER_PROMPTS = [
  'What is my assigned bus and route?',
  'How do I mark QR or manual attendance?',
  'How to report a bus delay or breakdown?',
];

const ADMIN_PROMPTS = [
  'Summarize current fleet and pending items',
  'How do I verify student PhonePe UTR payments?',
  'How to edit bus number, route, driver, or capacity?',
];

export default function GeminiChatbot({ user }: GeminiChatbotProps) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [threadId, setThreadId] = useState<string | null>(null);
  const [streaming, setStreaming] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const listEndRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const prevRoleRef = useRef<string | null>(user ? `${user.role}:${user.accountId}` : null);

  // Reset thread when switching logged-in account or logging in/out
  useEffect(() => {
    const currentKey = user ? `${user.role}:${user.accountId}` : null;
    if (prevRoleRef.current !== currentKey) {
      prevRoleRef.current = currentKey;
      abortRef.current?.abort();
      setThreadId(null);
      setMessages([]);
      setErrorMsg(null);
      setStreaming(false);
    }
  }, [user]);

  useEffect(() => {
    if (open) {
      listEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, open, streaming]);

  const starterPrompts =
    user?.role === 'student'
      ? STUDENT_PROMPTS
      : user?.role === 'driver'
        ? DRIVER_PROMPTS
        : user?.role === 'admin'
          ? ADMIN_PROMPTS
          : GUEST_PROMPTS;

  function handleNewChat() {
    abortRef.current?.abort();
    setMessages([]);
    setThreadId(null);
    setErrorMsg(null);
    setStreaming(false);
  }

  async function sendMessage(textToSend: string) {
    const trimmed = textToSend.trim();
    if (!trimmed || streaming) return;

    setErrorMsg(null);
    setInput('');

    const userMsgId = `u-${Date.now()}`;
    const botMsgId = `a-${Date.now() + 1}`;
    const priorHistory = messages.slice(-10).map((m) => ({ role: m.role, text: m.text }));

    setMessages((prev) => [
      ...prev,
      { id: userMsgId, role: 'user', text: trimmed },
      { id: botMsgId, role: 'assistant', text: '' },
    ]);
    setStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      const token = getSessionToken();
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }

      const response = await fetch('/api/chat', {
        method: 'POST',
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          message: trimmed,
          threadId,
          history: priorHistory,
        }),
      });

      const contentType = response.headers.get('content-type') ?? '';
      if (!response.ok || contentType.includes('application/json')) {
        const payload = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(payload?.error || `Chat request failed (${response.status})`);
      }

      if (!response.body) {
        throw new Error('No response stream received from assistant.');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let currentEvent = 'message';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          if (line.startsWith('event:')) {
            currentEvent = line.slice(6).trim();
          } else if (line.startsWith('data:')) {
            const rawData = line.slice(5).trim();
            if (!rawData) continue;
            try {
              const parsed = JSON.parse(rawData) as {
                threadId?: string;
                text?: string;
                error?: string;
              };
              if (currentEvent === 'meta' && parsed.threadId) {
                setThreadId(parsed.threadId);
              } else if (currentEvent === 'delta' && parsed.text) {
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === botMsgId ? { ...m, text: m.text + parsed.text } : m,
                  ),
                );
              } else if (currentEvent === 'done' && parsed.threadId) {
                setThreadId(parsed.threadId);
              } else if (currentEvent === 'error') {
                throw new Error(parsed.error || 'Gemini assistant encountered an error.');
              }
            } catch (parseErr) {
              if (parseErr instanceof Error && currentEvent === 'error') {
                throw parseErr;
              }
            }
          } else if (line === '') {
            currentEvent = 'message';
          }
        }
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      const msg = err instanceof Error ? err.message : 'Unable to connect to Gemini assistant.';
      setErrorMsg(msg);
      setMessages((prev) => prev.filter((m) => !(m.id === botMsgId && m.text.trim() === '')));
    } finally {
      setStreaming(false);
      abortRef.current = null;
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void sendMessage(input);
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendMessage(input);
    }
  }

  return (
    <>
      {/* Floating Launcher Button */}
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open Transport Assistant Chatbot"
          className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 rounded-full bg-blue-700 px-4 py-3 text-sm font-semibold text-white shadow-lg transition hover:bg-blue-800 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2"
        >
          <Sparkles className="h-4 w-4" />
          <span>Ask Bus AI</span>
        </button>
      )}

      {/* Chat Drawer / Card */}
      {open && (
        <div
          role="dialog"
          aria-label="Gemini Transport Assistant"
          className="fixed bottom-4 right-4 z-50 flex h-[540px] max-h-[82vh] w-[calc(100vw-2rem)] max-w-[400px] flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl"
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-slate-200 bg-blue-700 px-4 py-3 text-white">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/15">
                <Bot className="h-4 w-4 text-white" />
              </div>
              <div>
                <h3 className="text-sm font-semibold leading-tight">College Bus AI Assistant</h3>
                <p className="text-[11px] text-blue-100">
                  {user ? `${user.fullName} · ${user.role}` : 'Routes, timings, stops & fees'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleNewChat}
                title="New conversation"
                aria-label="New conversation"
                className="rounded-md p-1.5 text-blue-100 hover:bg-white/15 hover:text-white"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                title="Close chat"
                aria-label="Close chat"
                className="rounded-md p-1.5 text-blue-100 hover:bg-white/15 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Messages Area */}
          <div className="flex-1 space-y-3 overflow-y-auto bg-slate-50/70 p-3.5">
            {messages.length === 0 ? (
              <div className="space-y-3 py-2">
                <div className="rounded-lg border border-blue-100 bg-white p-3.5 text-xs text-slate-600 shadow-xs">
                  <div className="mb-1 flex items-center gap-1.5 font-semibold text-blue-800">
                    <MessageSquare className="h-3.5 w-3.5" />
                    <span>Ask in English, Marathi, or Hindi</span>
                  </div>
                  <p>
                    I can help with all 20 college bus routes, boarding stop timings, 50% semester
                    &amp; yearly fees, PhonePe UPI steps, and your transport account details.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <p className="px-1 text-[11px] font-medium uppercase tracking-wide text-slate-400">
                    Quick Questions
                  </p>
                  <div className="flex flex-col gap-1.5">
                    {starterPrompts.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => void sendMessage(prompt)}
                        className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-left text-xs font-medium text-slate-700 transition hover:border-blue-300 hover:bg-blue-50/60 hover:text-blue-800"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[85%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                      m.role === 'user'
                        ? 'bg-blue-700 text-white shadow-xs'
                        : 'border border-slate-200 bg-white text-slate-800 shadow-xs'
                    }`}
                  >
                    {m.text || (streaming && m.role === 'assistant' ? 'Thinking...' : '')}
                  </div>
                </div>
              ))
            )}

            {errorMsg && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {errorMsg}
              </div>
            )}
            <div ref={listEndRef} />
          </div>

          {/* Composer */}
          <form onSubmit={handleSubmit} className="border-t border-slate-200 bg-white p-2.5">
            <div className="flex items-end gap-2">
              <textarea
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Ask about bus routes, stops, fees..."
                disabled={streaming}
                className="max-h-24 min-h-[38px] flex-1 resize-none rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none disabled:bg-slate-100"
              />
              <button
                type="submit"
                disabled={streaming || !input.trim()}
                aria-label="Send message"
                className="inline-flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-lg bg-blue-700 text-white transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
