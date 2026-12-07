import React, { useState, useRef, useEffect } from 'react';
import { chatbotAPI } from '../../api';
import { FiSend, FiMessageSquare, FiPlus, FiTrash2, FiChevronLeft } from 'react-icons/fi';
import { format } from 'date-fns';
import useFetch from '../../hooks/useFetch';
import toast from 'react-hot-toast';

const SUGGESTIONS = [
  'Which medicine will run out first?',
  'What diseases are common in Bahirdar now?',
  'What medicines should I stock for malaria season?',
  'What health issues are common in Gondar?',
  'Show medicines expiring in 30 days',
  'What should I purchase for next month?',
  'What diseases affect Gambela region?',
  'List critical shortage medicines',
];

const ChatbotPage = () => {
  const { data: providerInfo } = useFetch(() => chatbotAPI.provider());
  const { data: conversations, refetch: refetchConversations } = useFetch(() => chatbotAPI.conversations());

  const [conversationId, setConversationId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [showHistory, setShowHistory] = useState(true);
  const bottomRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const startNewChat = () => {
    setConversationId(null);
    setMessages([]);
    setInput('');
    if (window.innerWidth < 768) setShowHistory(false);
  };

  const loadConversation = async (id) => {
    try {
      const { data } = await chatbotAPI.conversation(id);
      setConversationId(id);
      setMessages(data.data.messages || []);
      if (window.innerWidth < 768) setShowHistory(false);
    } catch {
      toast.error('Failed to load conversation');
    }
  };

  const deleteConversation = async (id, e) => {
    e.stopPropagation();
    try {
      await chatbotAPI.deleteConversation(id);
      if (conversationId === id) startNewChat();
      toast.success('Conversation deleted');
      refetchConversations();
    } catch {
      toast.error('Failed to delete');
    }
  };

  const sendMessage = async (text) => {
    const msg = text || input.trim();
    if (!msg || loading) return;
    setInput('');
    if (window.innerWidth < 768) setShowHistory(false);
    setMessages((prev) => [...prev, { role: 'user', content: msg, createdAt: new Date() }]);
    setLoading(true);
    try {
      const { data } = await chatbotAPI.send({ message: msg, conversationId });
      setConversationId(data.data.conversationId);
      setMessages((prev) => [...prev, { role: 'assistant', content: data.data.message, createdAt: new Date() }]);
      refetchConversations();
    } catch {
      setMessages((prev) => [...prev, {
        role: 'assistant',
        content: 'Sorry, I encountered an error. Please try again.',
        createdAt: new Date(),
      }]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex h-[calc(100vh-7rem)] lg:h-[calc(100vh-5rem)] -m-4 lg:-m-6 overflow-hidden">

      {/* ── Sidebar — always visible, 25% on mobile, 272px on desktop ── */}
      <div className="flex flex-col w-1/4 lg:w-72 bg-gray-900 flex-shrink-0 border-r border-gray-700 min-w-0">
        {/* New chat button */}
        <div className="p-3 border-b border-gray-700">
          <button
            onClick={startNewChat}
            className="flex items-center gap-2 w-full px-3 py-2.5 text-sm text-white bg-gray-700 hover:bg-gray-600 rounded-lg transition-colors font-medium"
          >
            <FiPlus className="w-4 h-4" /> New Chat
          </button>
        </div>

        {/* Provider badge */}
        <div className="px-3 py-2">
          <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-green-900 text-green-300 font-medium">
            ● AI Support
          </span>
        </div>

        {/* Conversations list */}
        <div className="flex-1 overflow-y-auto px-2 py-1 space-y-0.5">
          <p className="text-xs text-gray-500 px-2 py-1 uppercase tracking-wider">Recent Chats</p>
          {!conversations || conversations.length === 0 ? (
            <p className="text-xs text-gray-500 px-2 py-4 text-center">No conversations yet</p>
          ) : (
            conversations.map((conv) => (
              <div
                key={conv.id}
                onClick={() => loadConversation(conv.id)}
                className={`group flex items-center gap-2 px-3 py-2.5 rounded-lg cursor-pointer transition-colors ${
                  conversationId === conv.id
                    ? 'bg-gray-600 text-white'
                    : 'text-gray-300 hover:bg-gray-700'
                }`}
              >
                <FiMessageSquare className="w-3.5 h-3.5 flex-shrink-0 text-gray-400" />
                <span className="flex-1 text-xs truncate">{conv.title || 'New conversation'}</span>
                <button
                  onClick={(e) => deleteConversation(conv.id, e)}
                  className="opacity-0 group-hover:opacity-100 p-1 rounded text-gray-500 hover:text-red-400 transition-opacity"
                  title="Delete"
                >
                  <FiTrash2 className="w-3 h-3" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>

      {/* ── Main chat area ─────────────────────────────────── */}
      <div className="flex-1 flex flex-col bg-white min-w-0">

        {/* Chat header */}
        <div className="flex items-center gap-3 px-4 py-3 border-b border-gray-200 bg-white flex-shrink-0">
          {/* Back button — mobile only */}
          <button
            className="lg:hidden p-1.5 rounded-lg text-gray-400 hover:bg-gray-100"
            onClick={() => setShowHistory(true)}
          >
            <FiChevronLeft className="w-5 h-5" />
          </button>

          <div className="w-8 h-8 bg-primary-600 rounded-xl flex items-center justify-center flex-shrink-0">
            <FiMessageSquare className="text-white w-4 h-4" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-gray-900">PillGuard AI Assistant</p>
            <p className="text-xs text-gray-400 truncate">
              Inventory analysis · Regional health advisor · Ethiopia
            </p>
          </div>
          <button
            onClick={startNewChat}
            className="hidden lg:flex items-center gap-1.5 text-xs text-gray-500 hover:text-gray-700 px-2 py-1.5 rounded-lg hover:bg-gray-100"
          >
            <FiPlus className="w-3.5 h-3.5" /> New
          </button>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {messages.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full gap-5 text-center max-w-lg mx-auto">
              <div className="w-16 h-16 bg-primary-100 rounded-2xl flex items-center justify-center">
                <FiMessageSquare className="text-primary-600 w-8 h-8" />
              </div>
              <div>
                <p className="text-gray-700 font-semibold text-lg">How can I help you?</p>
                <p className="text-gray-400 text-sm mt-1">
                  Ask about inventory, medicine shortages, expiry, regional diseases, or purchasing guidance
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 w-full">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    onClick={() => sendMessage(s)}
                    className="text-left text-sm px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl hover:bg-primary-50 hover:border-primary-200 transition-colors text-gray-700"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg, i) => (
              <div key={i} className={`flex gap-3 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                {/* Assistant avatar */}
                {msg.role === 'assistant' && (
                  <div className="w-8 h-8 rounded-full bg-primary-600 flex items-center justify-center flex-shrink-0 mt-1">
                    <FiMessageSquare className="text-white w-4 h-4" />
                  </div>
                )}

                <div className={`max-w-[80%] ${msg.role === 'user' ? 'items-end' : 'items-start'} flex flex-col`}>
                  <div className={`rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-primary-600 text-white rounded-br-sm'
                      : 'bg-gray-100 text-gray-800 rounded-bl-sm'
                  }`}>
                    {msg.role === 'assistant' ? (
                      <div className="space-y-2">
                        {msg.content
                          .replace(/\*\*(.*?)\*\*/g, '$1')   // remove **bold**
                          .replace(/\*(.*?)\*/g, '$1')        // remove *italic*
                          .replace(/#{1,6}\s/g, '')           // remove headings
                          .split('\n')
                          .filter(line => line.trim())
                          .map((line, i) => {
                            const isBullet = line.trim().startsWith('*') || line.trim().startsWith('-') || line.trim().startsWith('•');
                            const text = line.replace(/^[\*\-•]\s*/, '').trim();
                            return isBullet ? (
                              <div key={i} className="flex gap-2">
                                <span className="text-primary-500 mt-0.5 flex-shrink-0">•</span>
                                <span>{text}</span>
                              </div>
                            ) : (
                              <p key={i}>{line.trim()}</p>
                            );
                          })
                        }
                      </div>
                    ) : (
                      <p className="whitespace-pre-wrap">{msg.content}</p>
                    )}
                  </div>
                  <p className="text-xs text-gray-400 mt-1 px-1">
                    {format(new Date(msg.createdAt), 'HH:mm')}
                  </p>
                </div>

                {/* User avatar */}
                {msg.role === 'user' && (
                  <div className="w-8 h-8 rounded-full bg-gray-300 flex items-center justify-center flex-shrink-0 mt-1 text-xs font-semibold text-gray-600">
                    U
                  </div>
                )}
              </div>
            ))
          )}

          {/* Typing indicator */}
          {loading && (
            <div className="flex gap-3 justify-start">
              <div className="w-8 h-8 rounded-full bg-primary-600 flex items-center justify-center flex-shrink-0">
                <FiMessageSquare className="text-white w-4 h-4" />
              </div>
              <div className="bg-gray-100 rounded-2xl rounded-bl-sm px-4 py-3">
                <div className="flex gap-1 items-center h-5">
                  {[0, 150, 300].map((delay) => (
                    <div key={delay}
                      className="w-2 h-2 bg-gray-400 rounded-full animate-bounce"
                      style={{ animationDelay: `${delay}ms` }}
                    />
                  ))}
                </div>
              </div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Input area */}
        <div className="p-4 border-t border-gray-200 bg-white flex-shrink-0">
          <div className="flex gap-2 items-end max-w-4xl mx-auto">
            <textarea
              className="flex-1 input resize-none py-3 max-h-32 text-sm"
              placeholder="Ask about inventory, diseases in any Ethiopian city, purchasing guidance..."
              value={input}
              rows={1}
              onChange={(e) => {
                setInput(e.target.value);
                e.target.style.height = 'auto';
                e.target.style.height = Math.min(e.target.scrollHeight, 128) + 'px';
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  sendMessage();
                }
              }}
              disabled={loading}
            />
            <button
              onClick={() => sendMessage()}
              disabled={loading || !input.trim()}
              className="btn-primary px-4 py-3 flex-shrink-0"
            >
              <FiSend className="w-4 h-4" />
            </button>
          </div>
          <p className="text-xs text-gray-400 text-center mt-2">
            Press Enter to send · Shift+Enter for new line
          </p>
        </div>
      </div>
    </div>
  );
};

export default ChatbotPage;
