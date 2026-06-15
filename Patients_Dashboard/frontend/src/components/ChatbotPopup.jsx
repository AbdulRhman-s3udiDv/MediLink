import React, { useState, useRef, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X, Send, Bot, Sparkles, AlertTriangle, ChevronDown, ChevronUp,
  BookOpen, Stethoscope, MessageCircle, Trash2, Loader2,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';

// Use relative /chat path — Vite dev proxy rewrites → http://127.0.0.1:8003/api
// In production, point VITE_CHATBOT_URL to the real chatbot server
const CHATBOT_URL = import.meta.env.VITE_CHATBOT_URL || '';

// ─── helpers ─────────────────────────────────────────────────────────────────
const getIntentMeta = (t) => ({
  MEDICAL:     { label: t('popup.Medical Query'),  color: '#0066cc', bg: 'rgba(0,102,204,0.1)',  Icon: Stethoscope },
  NON_MEDICAL: { label: t('popup.General'),        color: '#00b386', bg: 'rgba(0,179,134,0.1)',  Icon: MessageCircle },
  EMERGENCY:   { label: t('popup.EMERGENCY'),      color: '#e63946', bg: 'rgba(230,57,70,0.12)', Icon: AlertTriangle },
});

function SourcesAccordion({ sources, t }) {
  const [open, setOpen] = useState(false);
  if (!sources || sources.length === 0) return null;
  return (
    <div style={{ marginTop: '0.6rem' }}>
      <button
        onClick={() => setOpen(v => !v)}
        style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', background: 'rgba(0,102,204,0.07)', border: '1px solid rgba(0,102,204,0.15)', borderRadius: '8px', padding: '0.3rem 0.7rem', cursor: 'pointer', fontSize: '0.75rem', color: '#0066cc', fontWeight: 600 }}
      >
        <BookOpen size={12} />
        {sources.length} {sources.length > 1 ? t('popup.sources') : t('popup.source')}
        {open ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
            style={{ overflow: 'hidden' }}
          >
            <div style={{ marginTop: '0.4rem', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
              {sources.slice(0, 4).map((src, i) => (
                <div key={i} style={{ background: 'rgba(0,0,0,0.03)', borderRadius: '8px', padding: '0.5rem 0.75rem', fontSize: '0.75rem', color: 'var(--text-muted)', lineHeight: 1.5, borderLeft: '3px solid rgba(0,102,204,0.3)' }}>
                  {src.source && <div style={{ fontWeight: 700, marginBottom: '0.2rem', color: '#0066cc' }}>{src.source}</div>}
                  {src.text && <div style={{ WebkitLineClamp: 3, display: '-webkit-box', WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{src.text}</div>}
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function TypingDots() {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '4px', padding: '4px 0' }}>
      {[0, 1, 2].map(i => (
        <motion.div
          key={i}
          style={{ width: 7, height: 7, borderRadius: '50%', background: '#0066cc' }}
          animate={{ y: [0, -5, 0], opacity: [0.4, 1, 0.4] }}
          transition={{ duration: 0.9, repeat: Infinity, delay: i * 0.2 }}
        />
      ))}
    </div>
  );
}

function Message({ msg, t }) {
  const isUser    = msg.role === 'user';
  const isEmergency = msg.intent === 'EMERGENCY';
  const intentMeta  = getIntentMeta(t)[msg.intent];

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      style={{
        display: 'flex',
        flexDirection: isUser ? 'row-reverse' : 'row',
        gap: '0.6rem',
        alignItems: 'flex-start',
        marginBottom: '0.75rem',
      }}
    >
      {/* Avatar */}
      {!isUser && (
        <div style={{ width: 32, height: 32, borderRadius: '50%', background: isEmergency ? '#e63946' : 'linear-gradient(135deg, #0066cc, #00b386)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          {isEmergency ? <AlertTriangle size={16} color="white" /> : <Bot size={16} color="white" />}
        </div>
      )}

      {/* Bubble */}
      <div style={{ maxWidth: '78%' }}>
        {/* Intent badge */}
        {!isUser && msg.intent && intentMeta && (
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', padding: '0.15rem 0.55rem', borderRadius: '20px', background: intentMeta.bg, color: intentMeta.color, fontSize: '0.7rem', fontWeight: 700, marginBottom: '0.3rem' }}>
            <intentMeta.Icon size={10} />
            {intentMeta.label}
          </div>
        )}

        <div style={{
          padding: '0.7rem 1rem',
          borderRadius: isUser ? '18px 18px 4px 18px' : '18px 18px 18px 4px',
          background: isUser
            ? 'linear-gradient(135deg, #0066cc, #0055aa)'
            : isEmergency
              ? 'rgba(230,57,70,0.08)'
              : 'rgba(255,255,255,0.9)',
          color: isUser ? 'white' : isEmergency ? '#c1121f' : 'var(--text-main)',
          boxShadow: '0 2px 8px rgba(0,0,0,0.08)',
          border: isEmergency ? '1px solid rgba(230,57,70,0.3)' : isUser ? 'none' : '1px solid rgba(0,0,0,0.06)',
          direction: 'rtl',
          textAlign: 'right',
          lineHeight: 1.7,
          fontSize: '0.9rem',
          wordBreak: 'break-word',
        }}>
          {msg.isTyping ? <TypingDots /> : msg.content}
        </div>

        {/* Sources */}
        {!isUser && !msg.isTyping && <SourcesAccordion sources={msg.sources} t={t} />}

        {/* Timestamp */}
        <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)', marginTop: '0.2rem', textAlign: isUser ? 'right' : 'left' }}>
          {msg.time}
        </div>
      </div>
    </motion.div>
  );
}

// ─── Main popup ───────────────────────────────────────────────────────────────
export default function ChatbotPopup() {
  const { t } = useTranslation();
  const [isOpen,      setIsOpen]      = useState(false);
  const [messages,    setMessages]    = useState([]);
  const [inputText,   setInputText]   = useState('');
  const [isStreaming, setIsStreaming]  = useState(false);
  const [error,       setError]       = useState('');
  const [unread,      setUnread]      = useState(false);

  const messagesEndRef = useRef(null);
  const inputRef       = useRef(null);
  const esRef          = useRef(null);
  // Stable session ID for this browser tab — keeps conversation memory on server
  const sessionId      = useRef(crypto.randomUUID());

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, []);

  useEffect(() => { scrollToBottom(); }, [messages, scrollToBottom]);

  useEffect(() => {
    if (isOpen) {
      setUnread(false);
      inputRef.current?.focus();
      // Welcome message
      if (messages.length === 0) {
        setMessages([{
          id:      Date.now(),
          role:    'bot',
          content: t('popup.Welcome'),
          intent:  null,
          sources: [],
          time:    new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          isTyping: false,
        }]);
      }
    }
  }, [isOpen]);

  const cancelStream = () => {
    if (esRef.current) { esRef.current.close(); esRef.current = null; }
    setIsStreaming(false);
  };

  const sendMessage = useCallback(async () => {
    const query = inputText.trim();
    if (!query || isStreaming) return;

    setInputText('');
    setError('');

    const ts = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const userMsg = { id: Date.now(), role: 'user', content: query, intent: null, sources: [], time: ts, isTyping: false };
    const botId   = Date.now() + 1;
    const botPlaceholder = { id: botId, role: 'bot', content: '', intent: null, sources: [], time: ts, isTyping: true };

    setMessages(prev => [...prev, userMsg, botPlaceholder]);
    setIsStreaming(true);

    // ── SSE streaming ────────────────────────────────────────────────────────
    const streamUrl = `${CHATBOT_URL}/chat/stream?query=${encodeURIComponent(query)}&role=patient&session_id=${sessionId.current}`;

    try {
      const es = new EventSource(streamUrl);
      esRef.current = es;

      let detectedIntent  = null;
      let pendingSources  = [];

      es.onmessage = (event) => {
        let parsed;
        try { parsed = JSON.parse(event.data); } catch { return; }

        const { type, data, english_query } = parsed;

        switch (type) {
          case 'intent':
            detectedIntent = data;
            // Update placeholder with intent badge while loading
            setMessages(prev => prev.map(m =>
              m.id === botId
                ? { ...m, intent: data, isTyping: true }
                : m
            ));
            break;

          case 'sources':
            pendingSources = data || [];
            break;

          case 'token':
            setMessages(prev => prev.map(m =>
              m.id === botId
                ? { ...m, content: (m.content || '') + data, intent: detectedIntent, isTyping: false }
                : m
            ));
            break;

          case 'arabic':
            // Final cleaned version — replaces streamed tokens
            setMessages(prev => prev.map(m =>
              m.id === botId
                ? { ...m, content: data, intent: detectedIntent, sources: pendingSources, isTyping: false }
                : m
            ));
            break;

          case 'emergency':
            setMessages(prev => prev.map(m =>
              m.id === botId
                ? { ...m, content: data, intent: 'EMERGENCY', sources: [], isTyping: false }
                : m
            ));
            es.close();
            esRef.current = null;
            setIsStreaming(false);
            break;

          case 'done':
            es.close();
            esRef.current = null;
            setIsStreaming(false);
            if (!isOpen) setUnread(true);
            break;

          case 'error':
            setError(data || t('popup.Generic error'));
            setMessages(prev => prev.filter(m => m.id !== botId));
            es.close();
            esRef.current = null;
            setIsStreaming(false);
            break;
        }
      };

      es.onerror = () => {
        setError(t('popup.Connection error'));
        setMessages(prev => prev.filter(m => m.id !== botId));
        es.close();
        esRef.current = null;
        setIsStreaming(false);
      };

    } catch (err) {
      setError('خطأ في الاتصال: ' + err.message);
      setMessages(prev => prev.filter(m => m.id !== botId));
      setIsStreaming(false);
    }
  }, [inputText, isStreaming, isOpen]);

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); }
  };

  const clearChat = () => {
    cancelStream();
    setMessages([]);
    setError('');
    // Wipe server-side session memory and start a fresh session
    fetch(`${CHATBOT_URL}/chat/session/${sessionId.current}`, { method: 'DELETE' }).catch(() => {});
    sessionId.current = crypto.randomUUID();
  };

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <>
      {/* ── Floating trigger button ── */}
      <AnimatePresence>
        {!isOpen && (
          <motion.button
            key="trigger"
            initial={{ scale: 0, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0, opacity: 0 }}
            whileHover={{ scale: 1.1 }}
            whileTap={{ scale: 0.95 }}
            onClick={() => setIsOpen(true)}
            style={{
              position: 'fixed',
              bottom: '2rem',
              right: '2rem',
              zIndex: 9998,
              width: '62px',
              height: '62px',
              borderRadius: '50%',
              border: 'none',
              background: 'linear-gradient(135deg, #0066cc, #00b386)',
              color: 'white',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 8px 32px rgba(0,102,204,0.4)',
            }}
          >
            <Sparkles size={26} />
            {unread && (
              <span style={{ position: 'absolute', top: 4, right: 4, width: 14, height: 14, borderRadius: '50%', background: '#e63946', border: '2px solid white' }} />
            )}
          </motion.button>
        )}
      </AnimatePresence>

      {/* ── Chat panel ── */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            key="panel"
            initial={{ opacity: 0, scale: 0.85, y: 60 }}
            animate={{ opacity: 1, scale: 1,    y: 0 }}
            exit={{ opacity: 0, scale: 0.85,    y: 60 }}
            transition={{ type: 'spring', stiffness: 300, damping: 28 }}
            style={{
              position: 'fixed',
              bottom: '2rem',
              right: '2rem',
              zIndex: 9999,
              width:  '390px',
              height: '600px',
              borderRadius: '24px',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              boxShadow: '0 24px 80px rgba(0,0,0,0.25), 0 0 0 1px rgba(255,255,255,0.6)',
              background: 'rgba(255,255,255,0.96)',
              backdropFilter: 'blur(20px)',
            }}
          >
            {/* ── Header ── */}
            <div style={{
              background: 'linear-gradient(135deg, #0066cc, #00b386)',
              padding: '1.1rem 1.4rem',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexShrink: 0,
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <div style={{ width: 40, height: 40, borderRadius: '50%', background: 'rgba(255,255,255,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', border: '2px solid rgba(255,255,255,0.4)' }}>
                  <Bot size={22} color="white" />
                </div>
                <div>
                  <div style={{ color: 'white', fontWeight: 800, fontSize: '1rem', letterSpacing: '0.01em' }}>MediLink AI</div>
                  <div style={{ color: 'rgba(255,255,255,0.8)', fontSize: '0.75rem', direction: 'rtl' }}>{t('popup.Smart Medical Assistant')}</div>
                </div>
              </div>
              <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                {isStreaming && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', color: 'rgba(255,255,255,0.8)', fontSize: '0.72rem' }}>
                    <Loader2 size={13} style={{ animation: 'spin 1s linear infinite' }} /> {t('popup.Processing')}
                  </div>
                )}
                <button onClick={clearChat} title="Clear chat"
                  style={{ background: 'rgba(255,255,255,0.2)', border: 'none', borderRadius: '50%', width: 32, height: 32, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white', transition: 'background 0.2s' }}
                  onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.35)'}
                  onMouseLeave={e => e.currentTarget.style.background = 'rgba(255,255,255,0.2)'}
                ><Trash2 size={15} /></button>
                <button onClick={() => { setIsOpen(false); cancelStream(); }} title="Close"
                  style={{ background: 'rgba(255,255,255,0.2)', border: 'none', borderRadius: '50%', width: 32, height: 32, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white', transition: 'background 0.2s' }}
                  onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.35)'}
                  onMouseLeave={e => e.currentTarget.style.background = 'rgba(255,255,255,0.2)'}
                ><X size={17} /></button>
              </div>
            </div>

            {/* Karnak badge */}
            <div style={{ background: 'rgba(0,102,204,0.04)', borderBottom: '1px solid rgba(0,0,0,0.06)', padding: '0.4rem 1.2rem', display: 'flex', gap: '0.5rem', alignItems: 'center', flexShrink: 0 }}>
              <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>Powered by</span>
              <span style={{ padding: '0.18rem 0.5rem', borderRadius: '10px', background: 'rgba(124,58,237,0.1)', color: '#7c3aed', fontSize: '0.65rem', fontWeight: 700 }}>Karnak-40B</span>
            </div>

            {/* ── Messages ── */}
            <div style={{ flex: 1, overflowY: 'auto', padding: '1rem', scrollBehavior: 'smooth' }}>
              {messages.map(msg => <Message key={msg.id} msg={msg} t={t} />)}
              <div ref={messagesEndRef} />
            </div>

            {/* ── Error bar ── */}
            <AnimatePresence>
              {error && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
                  style={{ background: 'rgba(230,57,70,0.08)', borderTop: '1px solid rgba(230,57,70,0.2)', padding: '0.5rem 1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexShrink: 0 }}
                >
                  <span style={{ color: '#e63946', fontSize: '0.82rem', direction: 'rtl' }}>{error}</span>
                  <button onClick={() => setError('')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#e63946' }}><X size={14} /></button>
                </motion.div>
              )}
            </AnimatePresence>

            {/* ── Input ── */}
            <div style={{ padding: '0.9rem 1rem', borderTop: '1px solid rgba(0,0,0,0.07)', flexShrink: 0, background: 'rgba(255,255,255,0.95)' }}>
              <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'flex-end' }}>
                <textarea
                  ref={inputRef}
                  rows={1}
                  value={inputText}
                  onChange={e => setInputText(e.target.value)}
                  onKeyDown={handleKeyDown}
                  disabled={isStreaming}
                  placeholder={t('popup.Type your medical question')}
                  dir="rtl"
                  style={{
                    flex: 1,
                    padding: '0.7rem 0.9rem',
                    borderRadius: '14px',
                    border: '1.5px solid rgba(0,0,0,0.12)',
                    background: 'rgba(0,0,0,0.02)',
                    color: 'var(--text-main)',
                    fontSize: '0.9rem',
                    resize: 'none',
                    fontFamily: 'inherit',
                    lineHeight: 1.5,
                    direction: 'rtl',
                    textAlign: 'right',
                    maxHeight: '90px',
                    overflowY: 'auto',
                    outline: 'none',
                    transition: 'border-color 0.2s',
                  }}
                  onFocus={e => e.currentTarget.style.borderColor = '#0066cc'}
                  onBlur={e => e.currentTarget.style.borderColor = 'rgba(0,0,0,0.12)'}
                />
                <button
                  onClick={sendMessage}
                  disabled={!inputText.trim() || isStreaming}
                  style={{
                    width: 42, height: 42,
                    borderRadius: '50%',
                    border: 'none',
                    background: (!inputText.trim() || isStreaming)
                      ? 'rgba(0,0,0,0.1)'
                      : 'linear-gradient(135deg, #0066cc, #00b386)',
                    color: (!inputText.trim() || isStreaming) ? '#aaa' : 'white',
                    cursor: (!inputText.trim() || isStreaming) ? 'not-allowed' : 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    transition: 'all 0.2s',
                    boxShadow: (!inputText.trim() || isStreaming) ? 'none' : '0 4px 12px rgba(0,102,204,0.3)',
                  }}
                >
                  {isStreaming ? <Loader2 size={18} style={{ animation: 'spin 1s linear infinite' }} /> : <Send size={18} />}
                </button>
              </div>
              <p style={{ margin: '0.4rem 0 0', fontSize: '0.65rem', color: 'var(--text-muted)', textAlign: 'center' }}>
                {t('popup.Emergency note')}
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Spinner keyframes */}
      <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
    </>
  );
}
