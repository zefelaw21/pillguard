import React, { useState, useRef, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { chatbotAPI } from '../../api';
import { FiX, FiSend, FiMinus, FiClock, FiTrash2, FiZap } from 'react-icons/fi';
import { format } from 'date-fns';

const SUGGESTIONS = [
  '💊 Which medicine will run out first?',
  '🏥 What diseases are common in Bahirdar?',
  '📦 Show expiring medicines',
  '📈 How many medicines sold today?',
];

const FloatingChatbot = () => {
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [tab, setTab] = useState('chat');
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [conversationId, setConversationId] = useState(null);
  const [conversations, setConversations] = useState([]);
  const bottomRef = useRef(null);
  const inputRef = useRef(null);

  const isOnChatPage = location.pathname === '/chatbot';

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  useEffect(() => {
    if (open && !minimized) {
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  }, [open, minimized]);

  useEffect(() => {
    if (open && tab === 'history') {
      chatbotAPI.conversations().then(({ data }) => setConversations(data.data || [])).catch(() => {});
    }
  }, [open, tab]);

  if (isOnChatPage) return null;

  const sendMessage = async (text) => {
    const msg = text || input.trim();
    if (!msg || loading) return;
    setInput('');
    setTab('chat');
    setMessages((prev) => [...prev, { role: 'user', content: msg, createdAt: new Date() }]);
    setLoading(true);
    try {
      const { data } = await chatbotAPI.send({ message: msg, conversationId });
      setConversationId(data.data.conversationId);
      setMessages((prev) => [...prev, { role: 'assistant', content: data.data.message, createdAt: new Date() }]);
    } catch {
      setMessages((prev) => [...prev, { role: 'assistant', content: 'Sorry, something went wrong. Please try again.', createdAt: new Date() }]);
    } finally {
      setLoading(false);
    }
  };

  const loadConversation = async (id) => {
    try {
      const { data } = await chatbotAPI.conversation(id);
      setConversationId(id);
      setMessages(data.data.messages || []);
      setTab('chat');
    } catch {}
  };

  const deleteConversation = async (id, e) => {
    e.stopPropagation();
    try {
      await chatbotAPI.deleteConversation(id);
      setConversations(c => c.filter(cv => cv.id !== id));
      if (conversationId === id) { setConversationId(null); setMessages([]); }
    } catch {}
  };

  const cleanText = (text) => text
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/\*(.*?)\*/g, '$1')
    .replace(/#{1,6}\s/g, '');

  return (
    <>
      {/* ── Floating Trigger Button ───────────────────────── */}
      {!open && (
        <button
          onClick={() => { setOpen(true); setMinimized(false); }}
          title="Ask PillGuard AI"
          className="fixed z-40 bottom-20 right-4 lg:bottom-7 lg:right-5"
          style={{
            width: '58px',
            height: '58px',
            borderRadius: '16px',
            background: 'linear-gradient(135deg, #6366f1 0%, #8b5cf6 50%, #06b6d4 100%)',
            border: 'none',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0 8px 32px rgba(99,102,241,0.5), 0 2px 8px rgba(0,0,0,0.2)',
            transition: 'transform 0.2s, box-shadow 0.2s',
          }}
          onMouseEnter={e => {
            e.currentTarget.style.transform = 'scale(1.1) translateY(-2px)';
            e.currentTarget.style.boxShadow = '0 12px 40px rgba(99,102,241,0.65), 0 4px 12px rgba(0,0,0,0.25)';
          }}
          onMouseLeave={e => {
            e.currentTarget.style.transform = 'scale(1)';
            e.currentTarget.style.boxShadow = '0 8px 32px rgba(99,102,241,0.5), 0 2px 8px rgba(0,0,0,0.2)';
          }}
        >
          {/* Pulse ring */}
          <span style={{
            position: 'absolute',
            inset: '-4px',
            borderRadius: '20px',
            border: '2px solid rgba(139,92,246,0.4)',
            animation: 'pulse-ring 2s ease-out infinite',
          }} />
          <FiZap style={{ color: 'white', width: '22px', height: '22px' }} />

          {/* "AI" badge */}
          <span style={{
            position: 'absolute',
            top: '-6px',
            right: '-6px',
            background: 'linear-gradient(135deg, #f59e0b, #ef4444)',
            color: 'white',
            fontSize: '9px',
            fontWeight: 800,
            padding: '2px 5px',
            borderRadius: '6px',
            letterSpacing: '0.05em',
            boxShadow: '0 2px 6px rgba(239,68,68,0.5)',
          }}>AI</span>
        </button>
      )}

      {/* ── Chat Window ────────────────────────────────────── */}
      {open && (
        <div
          className="fixed z-50 bottom-20 right-2 left-2 lg:bottom-7 lg:right-5 lg:left-auto"
          style={{
            width: minimized ? '220px' : undefined,
            height: minimized ? '48px' : 'min(500px, calc(100vh - 140px))',
            borderRadius: '20px',
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
            boxShadow: '0 24px 64px rgba(0,0,0,0.3), 0 8px 24px rgba(99,102,241,0.2)',
            border: '1px solid rgba(99,102,241,0.2)',
            transition: 'height 0.25s ease, width 0.25s ease',
            maxWidth: '370px',
          }}
        >
          {/* Header */}
          <div style={{
            background: 'linear-gradient(135deg, #4f46e5 0%, #7c3aed 50%, #0891b2 100%)',
            padding: '12px 14px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexShrink: 0,
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              {/* AI avatar */}
              <div style={{
                width: '32px', height: '32px', borderRadius: '10px',
                background: 'rgba(255,255,255,0.2)',
                backdropFilter: 'blur(8px)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                flexShrink: 0,
              }}>
                <FiZap style={{ color: 'white', width: '16px', height: '16px' }} />
              </div>
              <div>
                <p style={{ color: 'white', fontWeight: 700, fontSize: '13px', lineHeight: 1.2 }}>PillGuard AI</p>
                {!minimized && (
                  <p style={{ color: 'rgba(255,255,255,0.7)', fontSize: '10px' }}>
                    <span style={{
                      display: 'inline-block', width: '6px', height: '6px',
                      borderRadius: '50%', background: '#4ade80',
                      marginRight: '4px', verticalAlign: 'middle',
                    }} />
                    Online · Inventory & Health Advisor
                  </p>
                )}
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
              {!minimized && (
                <>
                  <button
                    onClick={() => setTab('chat')}
                    style={{
                      padding: '3px 10px', fontSize: '11px', fontWeight: 600,
                      borderRadius: '6px', border: 'none', cursor: 'pointer',
                      background: tab === 'chat' ? 'rgba(255,255,255,0.95)' : 'transparent',
                      color: tab === 'chat' ? '#4f46e5' : 'rgba(255,255,255,0.7)',
                      transition: 'all 0.15s',
                    }}
                  >Chat</button>
                  <button
                    onClick={() => setTab('history')}
                    style={{
                      padding: '3px 10px', fontSize: '11px', fontWeight: 600,
                      borderRadius: '6px', border: 'none', cursor: 'pointer',
                      background: tab === 'history' ? 'rgba(255,255,255,0.95)' : 'transparent',
                      color: tab === 'history' ? '#4f46e5' : 'rgba(255,255,255,0.7)',
                      transition: 'all 0.15s',
                    }}
                  >History</button>
                </>
              )}
              <button
                onClick={() => setMinimized(!minimized)}
                style={{ padding: '4px', background: 'transparent', border: 'none', cursor: 'pointer', color: 'rgba(255,255,255,0.7)' }}
              >
                <FiMinus style={{ width: '14px', height: '14px' }} />
              </button>
              <button
                onClick={() => setOpen(false)}
                style={{ padding: '4px', background: 'transparent', border: 'none', cursor: 'pointer', color: 'rgba(255,255,255,0.7)' }}
              >
                <FiX style={{ width: '14px', height: '14px' }} />
              </button>
            </div>
          </div>

          {!minimized && (
            <>
              {/* ── Chat Tab ───────────────────────────────── */}
              {tab === 'chat' && (
                <>
                  {/* Messages area */}
                  <div style={{
                    flex: 1, overflowY: 'auto', padding: '14px',
                    background: '#0f172a',
                    display: 'flex', flexDirection: 'column', gap: '10px',
                  }}>
                    {messages.length === 0 ? (
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', gap: '12px' }}>
                        {/* Welcome icon */}
                        <div style={{
                          width: '52px', height: '52px', borderRadius: '16px',
                          background: 'linear-gradient(135deg, #6366f1, #8b5cf6)',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                          boxShadow: '0 8px 24px rgba(99,102,241,0.4)',
                        }}>
                          <FiZap style={{ color: 'white', width: '24px', height: '24px' }} />
                        </div>
                        <div style={{ textAlign: 'center' }}>
                          <p style={{ color: 'white', fontWeight: 700, fontSize: '14px', margin: 0 }}>Hello! I'm PillGuard AI</p>
                          <p style={{ color: '#64748b', fontSize: '11px', marginTop: '4px' }}>Ask me anything about your inventory or health</p>
                        </div>
                        {/* Suggestions */}
                        <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                          {SUGGESTIONS.map((s) => (
                            <button key={s} onClick={() => sendMessage(s.replace(/^[^\s]+\s/, ''))}
                              style={{
                                width: '100%', textAlign: 'left',
                                padding: '8px 12px', fontSize: '11px',
                                background: 'rgba(99,102,241,0.1)',
                                border: '1px solid rgba(99,102,241,0.25)',
                                borderRadius: '10px', cursor: 'pointer',
                                color: '#a5b4fc',
                                transition: 'background 0.15s',
                              }}
                              onMouseEnter={e => e.currentTarget.style.background = 'rgba(99,102,241,0.2)'}
                              onMouseLeave={e => e.currentTarget.style.background = 'rgba(99,102,241,0.1)'}
                            >{s}</button>
                          ))}
                        </div>
                      </div>
                    ) : (
                      messages.map((msg, i) => (
                        <div key={i} style={{ display: 'flex', justifyContent: msg.role === 'user' ? 'flex-end' : 'flex-start' }}>
                          {msg.role === 'assistant' && (
                            <div style={{
                              width: '24px', height: '24px', borderRadius: '8px', flexShrink: 0,
                              background: 'linear-gradient(135deg, #6366f1, #8b5cf6)',
                              display: 'flex', alignItems: 'center', justifyContent: 'center',
                              marginRight: '7px', marginTop: '2px',
                            }}>
                              <FiZap style={{ color: 'white', width: '11px', height: '11px' }} />
                            </div>
                          )}
                          <div style={{
                            maxWidth: '80%',
                            padding: '8px 12px',
                            borderRadius: msg.role === 'user' ? '14px 14px 4px 14px' : '14px 14px 14px 4px',
                            background: msg.role === 'user'
                              ? 'linear-gradient(135deg, #6366f1, #8b5cf6)'
                              : 'rgba(30,41,59,0.9)',
                            border: msg.role === 'assistant' ? '1px solid rgba(99,102,241,0.2)' : 'none',
                            boxShadow: msg.role === 'user'
                              ? '0 4px 12px rgba(99,102,241,0.3)'
                              : '0 2px 8px rgba(0,0,0,0.3)',
                          }}>
                            {msg.role === 'assistant' ? (
                              <div style={{ fontSize: '12px', color: '#e2e8f0', lineHeight: '1.6' }}>
                                {cleanText(msg.content).split('\n').filter(l => l.trim()).map((line, j) => {
                                  const isBullet = /^[-•*]/.test(line.trim());
                                  return isBullet ? (
                                    <div key={j} style={{ display: 'flex', gap: '6px', marginBottom: '2px' }}>
                                      <span style={{ color: '#a78bfa', flexShrink: 0 }}>▸</span>
                                      <span>{line.replace(/^[-•*]\s*/, '')}</span>
                                    </div>
                                  ) : (
                                    <p key={j} style={{ margin: '0 0 3px 0' }}>{line}</p>
                                  );
                                })}
                              </div>
                            ) : (
                              <p style={{ fontSize: '12px', color: 'white', margin: 0 }}>{msg.content}</p>
                            )}
                            <p style={{
                              fontSize: '9px', margin: '4px 0 0 0',
                              color: msg.role === 'user' ? 'rgba(255,255,255,0.5)' : '#475569',
                            }}>
                              {format(new Date(msg.createdAt), 'HH:mm')}
                            </p>
                          </div>
                        </div>
                      ))
                    )}

                    {/* Typing indicator */}
                    {loading && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
                        <div style={{
                          width: '24px', height: '24px', borderRadius: '8px', flexShrink: 0,
                          background: 'linear-gradient(135deg, #6366f1, #8b5cf6)',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                        }}>
                          <FiZap style={{ color: 'white', width: '11px', height: '11px' }} />
                        </div>
                        <div style={{
                          padding: '10px 14px', borderRadius: '14px 14px 14px 4px',
                          background: 'rgba(30,41,59,0.9)',
                          border: '1px solid rgba(99,102,241,0.2)',
                          display: 'flex', gap: '5px', alignItems: 'center',
                        }}>
                          {[0, 150, 300].map(d => (
                            <div key={d} style={{
                              width: '6px', height: '6px', borderRadius: '50%',
                              background: '#a78bfa',
                              animation: 'bounce 1.2s ease-in-out infinite',
                              animationDelay: `${d}ms`,
                            }} />
                          ))}
                        </div>
                      </div>
                    )}
                    <div ref={bottomRef} />
                  </div>

                  {/* Input bar */}
                  <div style={{
                    padding: '10px 12px',
                    background: '#1e293b',
                    borderTop: '1px solid rgba(99,102,241,0.2)',
                    display: 'flex', gap: '8px', alignItems: 'center', flexShrink: 0,
                  }}>
                    <input
                      ref={inputRef}
                      style={{
                        flex: 1, background: 'rgba(15,23,42,0.8)',
                        border: '1px solid rgba(99,102,241,0.3)',
                        borderRadius: '12px', padding: '8px 14px',
                        fontSize: '12px', color: 'white', outline: 'none',
                        transition: 'border-color 0.15s',
                      }}
                      placeholder="Ask anything about inventory or health..."
                      value={input}
                      onChange={(e) => setInput(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); sendMessage(); } }}
                      onFocus={e => e.target.style.borderColor = 'rgba(139,92,246,0.7)'}
                      onBlur={e => e.target.style.borderColor = 'rgba(99,102,241,0.3)'}
                      disabled={loading}
                    />
                    <button
                      onClick={() => sendMessage()}
                      disabled={loading || !input.trim()}
                      style={{
                        width: '36px', height: '36px', borderRadius: '10px', flexShrink: 0,
                        background: input.trim() && !loading
                          ? 'linear-gradient(135deg, #6366f1, #8b5cf6)'
                          : 'rgba(99,102,241,0.2)',
                        border: 'none', cursor: input.trim() && !loading ? 'pointer' : 'not-allowed',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        transition: 'all 0.15s',
                        boxShadow: input.trim() && !loading ? '0 4px 12px rgba(99,102,241,0.4)' : 'none',
                      }}
                    >
                      <FiSend style={{ color: 'white', width: '14px', height: '14px' }} />
                    </button>
                  </div>
                </>
              )}

              {/* ── History Tab ─────────────────────────────── */}
              {tab === 'history' && (
                <div style={{ flex: 1, overflowY: 'auto', background: '#0f172a' }}>
                  <div style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    padding: '10px 14px', borderBottom: '1px solid rgba(99,102,241,0.15)',
                  }}>
                    <p style={{ color: '#94a3b8', fontSize: '10px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', margin: 0 }}>
                      Recent Chats
                    </p>
                    <button
                      onClick={() => { setMessages([]); setConversationId(null); setTab('chat'); }}
                      style={{
                        fontSize: '11px', fontWeight: 700, color: '#a78bfa',
                        background: 'transparent', border: 'none', cursor: 'pointer',
                      }}
                    >+ New Chat</button>
                  </div>

                  {conversations.length === 0 ? (
                    <div style={{ textAlign: 'center', padding: '32px 16px' }}>
                      <FiClock style={{ color: '#334155', width: '28px', height: '28px', margin: '0 auto 8px' }} />
                      <p style={{ color: '#475569', fontSize: '12px', margin: 0 }}>No conversations yet</p>
                    </div>
                  ) : (
                    conversations.map((conv) => (
                      <div
                        key={conv.id}
                        onClick={() => loadConversation(conv.id)}
                        style={{
                          display: 'flex', alignItems: 'center', gap: '10px',
                          padding: '10px 14px', borderBottom: '1px solid rgba(99,102,241,0.08)',
                          cursor: 'pointer', transition: 'background 0.15s',
                        }}
                        onMouseEnter={e => e.currentTarget.style.background = 'rgba(99,102,241,0.08)'}
                        onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                      >
                        <div style={{
                          width: '28px', height: '28px', borderRadius: '8px', flexShrink: 0,
                          background: 'rgba(99,102,241,0.15)',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                        }}>
                          <FiClock style={{ color: '#a78bfa', width: '12px', height: '12px' }} />
                        </div>
                        <span style={{ flex: 1, fontSize: '12px', color: '#cbd5e1', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {conv.title || 'Chat'}
                        </span>
                        <button
                          onClick={(e) => deleteConversation(conv.id, e)}
                          style={{ background: 'transparent', border: 'none', cursor: 'pointer', padding: '2px', flexShrink: 0 }}
                        >
                          <FiTrash2 style={{ color: '#475569', width: '12px', height: '12px' }} />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Keyframe styles */}
      <style>{`
        @keyframes pulse-ring {
          0%   { transform: scale(1); opacity: 0.6; }
          70%  { transform: scale(1.18); opacity: 0; }
          100% { transform: scale(1.18); opacity: 0; }
        }
        @keyframes bounce {
          0%, 80%, 100% { transform: translateY(0); }
          40%            { transform: translateY(-6px); }
        }
      `}</style>
    </>
  );
};

export default FloatingChatbot;
