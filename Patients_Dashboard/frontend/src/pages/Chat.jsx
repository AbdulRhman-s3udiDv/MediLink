import React, { useState, useRef, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import {
  Send, Bot, Sparkles, AlertTriangle, ChevronDown, ChevronUp,
  BookOpen, Stethoscope, MessageCircle, Trash2, Loader2, Brain,
  Calendar, CheckCircle, User, Clock, Plus, History, X, FileText,
} from 'lucide-react';
import { supabase } from '../supabaseClient';
import { useTranslation } from 'react-i18next';
import VoiceCall from '../components/VoiceCall';

const CHATBOT_URL = import.meta.env.VITE_CHATBOT_URL || '';

// ── localStorage chat history ─────────────────────────────────────────────────
const HISTORY_KEY         = 'medilink_chat_history';
const CURRENT_SESSION_KEY = 'medilink_current_session';
const MAX_SESSIONS        = 10;

function genSessionId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function loadHistory() {
  try { return JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]'); }
  catch { return []; }
}

function saveHistory(sessions) {
  try { localStorage.setItem(HISTORY_KEY, JSON.stringify(sessions.slice(0, MAX_SESSIONS))); }
  catch {}
}

function loadCurrentSessionId() {
  try { return localStorage.getItem(CURRENT_SESSION_KEY) || null; }
  catch { return null; }
}

function saveCurrentSessionId(id) {
  try { localStorage.setItem(CURRENT_SESSION_KEY, id); }
  catch {}
}

function upsertSession(sessions, sessionId, messages) {
  const visibleMsgs = messages.filter(m => !m.isTyping && m.content && m.id !== 'welcome');
  if (!visibleMsgs.length) return sessions;
  const firstUser = visibleMsgs.find(m => m.role === 'user');
  const title = firstUser ? firstUser.content.slice(0, 60) : 'محادثة جديدة';
  const existing = sessions.findIndex(s => s.id === sessionId);
  const entry = {
    id: sessionId,
    title,
    updatedAt: new Date().toISOString(),
    messages: visibleMsgs.slice(-40),
  };
  if (existing >= 0) {
    const next = [...sessions];
    next[existing] = entry;
    return next;
  }
  return [entry, ...sessions];
}

const getIntentMeta = (t) => ({
  MEDICAL:     { label: t('chat.Medical Question'),    color: '#0066cc', bg: 'rgba(0,102,204,0.1)',  Icon: Stethoscope },
  NON_MEDICAL: { label: t('chat.General Chat'), color: '#00b386', bg: 'rgba(0,179,134,0.1)', Icon: MessageCircle },
  EMERGENCY:   { label: t('chat.Emergency!'),        color: '#e63946', bg: 'rgba(230,57,70,0.12)', Icon: AlertTriangle },
  BOOKING:     { label: t('chat.Book Appointment'),    color: '#7c3aed', bg: 'rgba(124,58,237,0.1)', Icon: Calendar },
});

const getQuickPrompts = (t) => [
  t('chat.prompt1'),
  t('chat.prompt2'),
  t('chat.prompt3'),
  t('chat.prompt4'),
];

// ─── Helper components ────────────────────────────────────────────────────────

function TypingDots() {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '6px 0' }}>
      {[0, 1, 2].map(i => (
        <motion.div key={i}
          style={{ width: 8, height: 8, borderRadius: '50%', background: '#0066cc' }}
          animate={{ y: [0, -6, 0], opacity: [0.35, 1, 0.35] }}
          transition={{ duration: 0.95, repeat: Infinity, delay: i * 0.18 }}
        />
      ))}
    </div>
  );
}

function SourcesAccordion({ sources }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  if (!sources?.length) return null;
  return (
    <div style={{ marginTop: '0.5rem' }}>
      <button onClick={() => setOpen(v => !v)} style={{
        display: 'flex', alignItems: 'center', gap: '0.35rem',
        background: 'rgba(0,102,204,0.07)', border: '1px solid rgba(0,102,204,0.18)',
        borderRadius: 8, padding: '0.28rem 0.65rem', cursor: 'pointer',
        fontSize: '0.72rem', color: '#0066cc', fontWeight: 700,
      }}>
        <BookOpen size={11} />
        {sources.length} {t('chat.sources')}
        {open ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} style={{ overflow: 'hidden' }}>
            <div style={{ marginTop: '0.4rem', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
              {sources.slice(0, 3).map((src, i) => (
                <div key={i} style={{
                  background: 'rgba(0,0,0,0.03)', borderRadius: 8,
                  padding: '0.45rem 0.7rem', fontSize: '0.72rem',
                  color: '#555', lineHeight: 1.55, borderLeft: '3px solid rgba(0,102,204,0.3)',
                }}>
                  {src.source && <div style={{ fontWeight: 700, marginBottom: '0.15rem', color: '#0066cc' }}>{src.source}</div>}
                  {src.text && <div style={{ WebkitLineClamp: 2, display: '-webkit-box', WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{src.text}</div>}
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ── Booking UI components ─────────────────────────────────────────────────────

function BookingCard({ data, onAction }) {
  const { t } = useTranslation();
  const { step } = data;

  if (step === 'pick_specialty') {
    return (
      <div style={{ marginTop: '0.5rem', display: 'flex', flexWrap: 'wrap', gap: '0.4rem', justifyContent: 'flex-end' }}>
        {(data.specialties || []).map((spec, i) => (
          <motion.button key={spec.id || i} whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.97 }}
            onClick={() => onAction(spec.name)}
            style={{
              padding: '0.45rem 0.85rem', borderRadius: 20, border: '1.5px solid rgba(124,58,237,0.3)',
              background: 'rgba(124,58,237,0.07)', color: '#7c3aed', cursor: 'pointer',
              fontSize: '0.82rem', fontWeight: 600, direction: 'rtl',
            }}>
            {spec.name}
          </motion.button>
        ))}
      </div>
    );
  }

  if (step === 'show_doctors') {
    return (
      <div style={{ marginTop: '0.5rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
        {(data.doctors || []).map((doc, i) => (
          <motion.button key={doc.id || i} whileHover={{ scale: 1.01 }} whileTap={{ scale: 0.99 }}
            onClick={() => onAction(`${i + 1}`)}
            style={{
              padding: '0.65rem 0.9rem', borderRadius: 12, border: '1.5px solid rgba(0,0,0,0.1)',
              background: 'rgba(255,255,255,0.9)', cursor: 'pointer', textAlign: 'right',
              direction: 'rtl', display: 'flex', justifyContent: 'space-between', alignItems: 'center',
              boxShadow: '0 2px 8px rgba(0,0,0,0.06)',
            }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <div style={{ width: 32, height: 32, borderRadius: '50%', background: 'linear-gradient(135deg,#7c3aed,#4f46e5)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <User size={15} color="white" />
              </div>
              <div>
                <div style={{ fontSize: '0.88rem', fontWeight: 700, color: '#1a1a2e' }}>{doc.name}</div>
                {doc.rating && <div style={{ fontSize: '0.68rem', color: '#f59e0b' }}>{'★'.repeat(Math.round(doc.rating))} {doc.rating.toFixed(1)}</div>}
              </div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 2 }}>
              {doc.fee && <span style={{ fontSize: '0.75rem', color: '#00b386', fontWeight: 700 }}>{doc.fee} جنيه</span>}
              <span style={{ fontSize: '0.65rem', color: '#aaa', background: 'rgba(124,58,237,0.07)', padding: '0.15rem 0.4rem', borderRadius: 8 }}>اختار</span>
            </div>
          </motion.button>
        ))}
      </div>
    );
  }

  if (step === 'ask_time_pref') {
    const timeOpts = [
      { label: '🌅 الصبح (7-12)', value: 'الصبح' },
      { label: '☀️ الضهر (12-5)', value: 'الضهر' },
      { label: '🌙 المساء (5-10)', value: 'المساء' },
      { label: '📅 أقرب موعد', value: 'أقرب موعد' },
    ];
    return (
      <div style={{ marginTop: '0.5rem', display: 'flex', flexWrap: 'wrap', gap: '0.4rem', justifyContent: 'flex-end' }}>
        {timeOpts.map(opt => (
          <motion.button key={opt.value} whileHover={{ scale: 1.04 }} whileTap={{ scale: 0.96 }}
            onClick={() => onAction(opt.value)}
            style={{
              padding: '0.5rem 0.9rem', borderRadius: 12, border: '1.5px solid rgba(124,58,237,0.3)',
              background: 'rgba(124,58,237,0.07)', color: '#7c3aed', cursor: 'pointer',
              fontSize: '0.82rem', fontWeight: 600, direction: 'rtl',
            }}>
            {opt.label}
          </motion.button>
        ))}
      </div>
    );
  }

  if (step === 'show_slots') {
    return (
      <div style={{ marginTop: '0.5rem' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
          {(data.slots || []).map((slot, i) => (
            <motion.button key={i} whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.98 }}
              onClick={() => onAction(`${i + 1}`)}
              style={{
                padding: '0.55rem 0.9rem', borderRadius: 12, border: '1.5px solid rgba(124,58,237,0.25)',
                background: 'rgba(255,255,255,0.95)', cursor: 'pointer', direction: 'rtl',
                display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                boxShadow: '0 1px 6px rgba(0,0,0,0.06)',
              }}>
              <span style={{ fontSize: '0.82rem', color: '#555' }}>{slot.date_ar}</span>
              <span style={{ fontSize: '0.9rem', fontWeight: 700, color: '#7c3aed', fontFamily: 'monospace' }}>{slot.time}</span>
            </motion.button>
          ))}
        </div>
      </div>
    );
  }

  if (step === 'confirm') {
    const { doctor_name, specialty, slot, doctor_fee } = data;
    return (
      <div style={{
        marginTop: '0.5rem', padding: '0.85rem 1rem', borderRadius: 14,
        background: 'rgba(124,58,237,0.05)', border: '1.5px solid rgba(124,58,237,0.2)',
        direction: 'rtl',
      }}>
        <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#7c3aed', marginBottom: '0.5rem' }}>تأكيد الحجز</div>
        {[
          ['الدكتور', doctor_name],
          ['التخصص', specialty],
          ['الموعد', slot ? `${slot.date_ar}  •  ${slot.time}` : ''],
          ['الرسوم', doctor_fee ? `${doctor_fee} جنيه` : ''],
        ].filter(([, v]) => v).map(([k, v]) => (
          <div key={k} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', color: '#333', marginBottom: '0.3rem' }}>
            <span style={{ color: '#888' }}>{k}</span>
            <span style={{ fontWeight: 600 }}>{v}</span>
          </div>
        ))}
        <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.75rem', justifyContent: 'flex-end' }}>
          <motion.button whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.97 }}
            onClick={() => onAction('تغيير')}
            style={{ padding: '0.45rem 0.9rem', borderRadius: 10, border: '1.5px solid #e63946', background: 'transparent', color: '#e63946', cursor: 'pointer', fontSize: '0.82rem', fontWeight: 600 }}>
            تغيير
          </motion.button>
          <motion.button whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.97 }}
            onClick={() => onAction('تأكيد')}
            style={{ padding: '0.45rem 1.1rem', borderRadius: 10, border: 'none', background: 'linear-gradient(135deg,#7c3aed,#4f46e5)', color: 'white', cursor: 'pointer', fontSize: '0.82rem', fontWeight: 700 }}>
            تأكيد الحجز
          </motion.button>
        </div>
      </div>
    );
  }

  if (step === 'confirmed') {
    return (
      <div style={{
        marginTop: '0.5rem', padding: '0.75rem 1rem', borderRadius: 12,
        background: 'rgba(0,179,134,0.1)', border: '1.5px solid rgba(0,179,134,0.3)',
        display: 'flex', alignItems: 'center', gap: '0.5rem', direction: 'rtl',
      }}>
        <CheckCircle size={20} color="#00b386" />
        <div>
          <div style={{ fontWeight: 700, color: '#00b386', fontSize: '0.88rem' }}>تم الحجز بنجاح! ✓</div>
          <div style={{ fontSize: '0.75rem', color: '#555', marginTop: 2 }}>يمكنك متابعة مواعيدك من صفحة المواعيد</div>
        </div>
      </div>
    );
  }

  return null;
}

// ── Message component ─────────────────────────────────────────────────────────

function Message({ msg, onBookingAction }) {
  const { t } = useTranslation();
  const isUser = msg.role === 'user';
  const isEmergency = msg.intent === 'EMERGENCY';
  const intentMeta = getIntentMeta(t)[msg.intent];

  // History-check announcement — compact info banner
  if (msg.isHistoryCheck) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35 }}
        style={{
          display: 'flex', alignItems: 'center', gap: '0.5rem',
          padding: '0.45rem 0.85rem', marginBottom: '0.6rem',
          background: 'rgba(124,58,237,0.07)',
          border: '1px solid rgba(124,58,237,0.18)',
          borderRadius: 20, alignSelf: 'flex-start',
          direction: 'rtl', width: 'fit-content', maxWidth: '85%',
        }}
      >
        <BookOpen size={13} color="#7c3aed" style={{ flexShrink: 0 }} />
        <span style={{ fontSize: '0.78rem', color: '#7c3aed', fontWeight: 600 }}>{msg.content}</span>
      </motion.div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: 'spring', stiffness: 400, damping: 28 }}
      style={{ display: 'flex', flexDirection: isUser ? 'row-reverse' : 'row', gap: '0.65rem', alignItems: 'flex-start', marginBottom: '1rem' }}
    >
      {!isUser && (
        <div style={{
          width: 36, height: 36, borderRadius: '50%', flexShrink: 0,
          background: isEmergency ? '#e63946' : 'linear-gradient(135deg,#0066cc,#00b386)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          boxShadow: '0 3px 10px rgba(0,102,204,0.3)',
        }}>
          {isEmergency ? <AlertTriangle size={17} color="white" /> : <Bot size={17} color="white" />}
        </div>
      )}

      <div style={{ maxWidth: '76%' }}>
        {!isUser && msg.intent && intentMeta && (
          <div style={{
            display: 'inline-flex', alignItems: 'center', gap: '0.3rem',
            padding: '0.15rem 0.55rem', borderRadius: 20, marginBottom: '0.3rem',
            background: intentMeta.bg, color: intentMeta.color, fontSize: '0.68rem', fontWeight: 700,
          }}>
            <intentMeta.Icon size={10} /> {intentMeta.label}
          </div>
        )}

        <div style={{
          padding: '0.75rem 1.05rem',
          borderRadius: isUser ? '20px 20px 4px 20px' : '20px 20px 20px 4px',
          background: isUser
            ? 'linear-gradient(135deg,#0066cc,#0055aa)'
            : isEmergency ? 'rgba(230,57,70,0.07)' : 'rgba(255,255,255,0.95)',
          color: isUser ? 'white' : isEmergency ? '#c1121f' : '#1a1a2e',
          boxShadow: isUser ? '0 4px 14px rgba(0,102,204,0.35)' : '0 2px 10px rgba(0,0,0,0.08)',
          border: isEmergency ? '1.5px solid rgba(230,57,70,0.3)' : isUser ? 'none' : '1px solid rgba(0,0,0,0.07)',
          direction: 'rtl', textAlign: 'right',
          lineHeight: 1.75, fontSize: '0.9rem', wordBreak: 'break-word', whiteSpace: 'pre-wrap',
        }}>
          {msg.isTyping ? <TypingDots /> : msg.content}
        </div>

        {/* Booking interactive card */}
        {!isUser && msg.bookingStep && (
          <BookingCard data={msg.bookingStep} onAction={onBookingAction} />
        )}

        <SourcesAccordion sources={msg.sources} />
        <div style={{ fontSize: '0.63rem', color: '#aaa', marginTop: '0.22rem', textAlign: isUser ? 'right' : 'left' }}>
          {msg.time}
        </div>
      </div>
    </motion.div>
  );
}

// ─── SOAP Summary Panel ───────────────────────────────────────────────────────

function SoapPanel({ summary, loading, onClose, onViewAppointments }) {
  const lines = (summary || '').split('\n');
  return (
    <div style={{
      flex: '0 0 50%', display: 'flex', flexDirection: 'column',
      borderLeft: '2px solid rgba(124,58,237,0.2)',
      background: 'linear-gradient(180deg,#faf8ff 0%,#f5f3ff 100%)',
      height: '100%', overflow: 'hidden',
    }}>
      <div style={{
        padding: '1rem 1.5rem', flexShrink: 0,
        background: 'linear-gradient(135deg,#7c3aed,#4f46e5)',
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        borderRadius: '0 16px 0 0',
        boxShadow: '0 4px 20px rgba(124,58,237,0.25)',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
          <div style={{
            width: 42, height: 42, borderRadius: '50%',
            background: 'rgba(255,255,255,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center',
            border: '2px solid rgba(255,255,255,0.4)',
          }}>
            <FileText size={20} color="white" />
          </div>
          <div>
            <div style={{ color: 'white', fontWeight: 800, fontSize: '1rem' }}>ملخص SOAP الطبي</div>
            <div style={{ color: 'rgba(255,255,255,0.78)', fontSize: '0.7rem', direction: 'rtl' }}>ملخص تلقائي بواسطة كرنك</div>
          </div>
        </div>
        <button
          onClick={onClose}
          title="إغلاق"
          style={{
            background: 'rgba(255,255,255,0.15)', border: 'none', borderRadius: '50%',
            width: 32, height: 32, cursor: 'pointer', color: 'white',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}
          onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.3)'}
          onMouseLeave={e => e.currentTarget.style.background = 'rgba(255,255,255,0.15)'}
        >
          <X size={14} />
        </button>
      </div>

      <div style={{ flex: 1, overflowY: 'auto', padding: '1.25rem 1.5rem', direction: 'rtl' }}>
        {loading ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', gap: '1rem' }}>
            <Loader2 size={36} color="#7c3aed" style={{ animation: 'spin 1s linear infinite' }} />
            <span style={{ color: '#7c3aed', fontSize: '0.88rem', fontWeight: 600 }}>جاري إنشاء الملخص الطبي بواسطة كرنك...</span>
          </div>
        ) : summary ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
            {lines.map((line, i) => {
              if (!line.trim()) return <div key={i} style={{ height: '0.5rem' }} />;
              if (/^\*\*[^*]+\*\*/.test(line)) {
                return (
                  <div key={i} style={{
                    fontWeight: 800, color: '#4f46e5', fontSize: '0.9rem',
                    padding: '0.5rem 0.85rem', background: 'rgba(124,58,237,0.08)',
                    borderRadius: 10, borderRight: '4px solid #7c3aed', marginTop: '0.6rem',
                  }}>
                    {line.replace(/\*\*/g, '')}
                  </div>
                );
              }
              return (
                <div key={i} style={{ fontSize: '0.85rem', color: '#333', lineHeight: 1.8, paddingRight: '0.5rem' }}>
                  {line.startsWith('[') && line.endsWith(']') ? line.slice(1, -1) : line}
                </div>
              );
            })}
          </div>
        ) : (
          <div style={{ textAlign: 'center', color: '#bbb', marginTop: '3rem', fontSize: '0.85rem' }}>لا يوجد ملخص</div>
        )}
      </div>

      {!loading && summary && (
        <div style={{ padding: '0.85rem 1.2rem', borderTop: '1px solid rgba(124,58,237,0.12)', flexShrink: 0, background: 'rgba(255,255,255,0.7)' }}>
          <motion.button
            whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.98 }}
            onClick={onViewAppointments}
            style={{
              width: '100%', padding: '0.6rem', borderRadius: 12, border: 'none',
              background: 'linear-gradient(135deg,#7c3aed,#4f46e5)', color: 'white',
              cursor: 'pointer', fontSize: '0.84rem', fontWeight: 700,
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem',
              direction: 'rtl',
            }}
          >
            <Calendar size={15} /> عرض المواعيد
          </motion.button>
        </div>
      )}
    </div>
  );
}

// ─── Main Chat Page ───────────────────────────────────────────────────────────

export default function Chat() {
  const { t } = useTranslation();
  const [chatHistory, setChatHistory]     = useState(() => loadHistory());
  const [sessionId, setSessionId]         = useState(() => {
    const savedId = loadCurrentSessionId();
    const history = loadHistory();
    if (savedId && history.find(s => s.id === savedId)) return savedId;
    return genSessionId();
  });
  const [messages, setMessages]           = useState(() => {
    const savedId = loadCurrentSessionId();
    const history = loadHistory();
    const sess = savedId && history.find(s => s.id === savedId);
    if (sess && sess.messages.length) return sess.messages;
    return [];    // will be filled by useEffect below
  });
  const [inputText, setInputText]         = useState('');
  const [isStreaming, setIsStreaming]      = useState(false);
  const [error, setError]                 = useState('');
  const [user, setUser]                   = useState(null);
  const [bookingActive, setBookingActive] = useState(false);
  const [sidebarOpen, setSidebarOpen]     = useState(false);
  const [showSplit, setShowSplit]         = useState(false);
  const [soapSummary, setSoapSummary]     = useState('');
  const [soapLoading, setSoapLoading]     = useState(false);

  const messagesEndRef = useRef(null);
  const inputRef       = useRef(null);
  const esRef          = useRef(null);
  const navigate       = useNavigate();

  // Load Supabase user on mount
  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.user) setUser(session.user);
    });
  }, []);

  // Show welcome only if no restored messages
  useEffect(() => {
    if (messages.length === 0) {
      setMessages([{
        id: 'welcome', role: 'bot', intent: null, sources: [], isTyping: false,
        content: t('chat.Welcome msg'),
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      }]);
    }
    setTimeout(() => inputRef.current?.focus(), 300);
  }, []);

  // Persist history + current session ID whenever messages change
  useEffect(() => {
    const visibleMsgs = messages.filter(m => !m.isTyping && m.content && m.id !== 'welcome');
    if (!visibleMsgs.length) return;
    saveCurrentSessionId(sessionId);
    setChatHistory(prev => {
      const next = upsertSession(prev, sessionId, messages);
      saveHistory(next);
      return next;
    });
  }, [messages, sessionId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const cancelStream = () => {
    if (esRef.current) { esRef.current.close(); esRef.current = null; }
    setIsStreaming(false);
  };

  const startNewChat = useCallback(() => {
    cancelStream();
    const newId = genSessionId();
    setSessionId(newId);
    saveCurrentSessionId(newId);
    setBookingActive(false);
    setShowSplit(false);
    setSoapSummary('');
    setSoapLoading(false);
    setError('');
    setInputText('');
    setMessages([{
      id: 'welcome', role: 'bot', intent: null, sources: [], isTyping: false,
      content: t('chat.Welcome msg'),
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    }]);
    setTimeout(() => inputRef.current?.focus(), 200);
  }, [t]);

  const loadSession = useCallback((sess) => {
    cancelStream();
    setSessionId(sess.id);
    saveCurrentSessionId(sess.id);
    setBookingActive(false);
    setShowSplit(false);
    setSoapSummary('');
    setSoapLoading(false);
    setError('');
    setInputText('');
    setMessages(sess.messages);
    setSidebarOpen(false);
    setTimeout(() => {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      inputRef.current?.focus();
    }, 100);
  }, []);

  const deleteSession = useCallback((e, id) => {
    e.stopPropagation();
    setChatHistory(prev => {
      const next = prev.filter(s => s.id !== id);
      saveHistory(next);
      return next;
    });
    if (id === sessionId) {
      try { localStorage.removeItem(CURRENT_SESSION_KEY); } catch {}
      startNewChat();
    }
  }, [sessionId, startNewChat]);

  const sendMessage = useCallback(async (overrideText) => {
    const query = (overrideText ?? inputText).trim();
    if (!query || isStreaming) return;

    // Always fetch current session to avoid null-user on first message (async auth timing)
    const { data: { session: authSession } } = await supabase.auth.getSession();
    const currentUserId = authSession?.user?.id || user?.id || null;

    setInputText('');
    setError('');

    const ts = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const now = Date.now();
    const userId = now;
    const botId  = now + 1;

    // Build history from last 8 messages for context (fallback when no server session)
    const historyForAPI = messages
      .filter(m => !m.isTyping && m.content && m.id !== 'welcome')
      .slice(-8)
      .map(m => ({ role: m.role === 'bot' ? 'assistant' : 'user', content: m.content }));

    setMessages(prev => [
      ...prev,
      { id: userId, role: 'user', content: query, intent: null, sources: [], time: ts, isTyping: false },
      { id: botId,  role: 'bot',  content: '',    intent: null, sources: [], time: ts, isTyping: true  },
    ]);
    setIsStreaming(true);

    // Use per-session ID so backend isolates memory per chat and RAG triggers correctly
    const serverSessionId = currentUserId ? `${currentUserId}_${sessionId}` : sessionId;

    const params = new URLSearchParams({
      query,
      role: 'patient',
      history: JSON.stringify(historyForAPI),
      session_id: serverSessionId,
    });

    const streamUrl = `${CHATBOT_URL}/chat/stream?${params.toString()}`;

    try {
      const es = new EventSource(streamUrl);
      esRef.current = es;
      let pendingSources = [];

      es.onmessage = (event) => {
        let parsed;
        try { parsed = JSON.parse(event.data); } catch { return; }
        const { type, data } = parsed;

        switch (type) {
          case 'history_check': {
            // Insert a separate "checking history" bubble above the bot typing indicator
            const histMsgId = `hist_${botId}`;
            setMessages(prev => {
              const withoutBot = prev.filter(m => m.id !== botId);
              return [
                ...withoutBot,
                {
                  id: histMsgId, role: 'bot', content: data,
                  intent: null, sources: [], time: ts,
                  isTyping: false, isHistoryCheck: true,
                },
                { id: botId, role: 'bot', content: '', intent: null, sources: [], time: ts, isTyping: true },
              ];
            });
            break;
          }

          case 'intent':
            setMessages(prev => prev.map(m =>
              m.id === botId ? { ...m, intent: data, isTyping: true } : m
            ));
            if (data === 'BOOKING') setBookingActive(true);
            break;

          case 'sources':
            pendingSources = data || [];
            break;

          case 'token':
            setMessages(prev => prev.map(m =>
              m.id === botId
                ? { ...m, content: (m.content || '') + data, isTyping: false }
                : m
            ));
            break;

          case 'arabic':
            // Final cleaned version — replaces the streamed tokens
            setMessages(prev => prev.map(m =>
              m.id === botId
                ? { ...m, content: data, sources: pendingSources, isTyping: false }
                : m
            ));
            break;

          case 'booking_step':
            // Attach the booking widget to the bot message
            setMessages(prev => prev.map(m =>
              m.id === botId
                ? { ...m, bookingStep: data, intent: 'BOOKING', isTyping: false }
                : m
            ));
            if (data.step === 'confirmed') setBookingActive(false);
            break;

          case 'booking_ready': {
            // Frontend makes the actual booking API call
            const bdata = data;
            setMessages(prev => prev.map(m =>
              m.id === botId ? { ...m, isTyping: false } : m
            ));
            // Book via patients backend
            supabase.auth.getSession().then(async ({ data: { session } }) => {
              if (!session) return;
              try {
                const res = await fetch('/api/appointments/book', {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${session.access_token}`,
                  },
                  body: JSON.stringify({
                    auth_user_id:  session.user.id,
                    doctor_id:     bdata.doctor_id,
                    scheduled_at:  bdata.scheduled_at,
                    reason:        bdata.reason,
                    full_name:     session.user.user_metadata?.full_name || '',
                    email:         session.user.email || '',
                  }),
                });
                if (res.ok) {
                  const bookingJson = await res.json();
                  const newApptId = bookingJson.data?.[0]?.id || null;
                  setMessages(prev => prev.map(m =>
                    m.id === botId
                      ? { ...m, bookingStep: { step: 'confirmed' }, intent: 'BOOKING' }
                      : m
                  ));
                  setBookingActive(false);
                  // Show split screen and generate SOAP summary via Karnak
                  setShowSplit(true);
                  setSoapLoading(true);
                  setSoapSummary('');
                  const soapSid = `${session.user.id}_${sessionId}`;
                  fetch(`${CHATBOT_URL}/chat/soap`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ session_id: soapSid, appointment_id: newApptId }),
                  }).then(r => r.json()).then(d => {
                    const soapText = d.soap || '';
                    setSoapSummary(soapText);
                    setSoapLoading(false);
                    // Persist SOAP locally so it survives page refresh
                    if (soapText) {
                      try {
                        localStorage.setItem(
                          `medilink_soap_${sessionId}`,
                          JSON.stringify({ soap: soapText, appointment_id: newApptId, timestamp: new Date().toISOString() })
                        );
                      } catch {}
                    }
                  }).catch(() => setSoapLoading(false));
                } else {
                  setError(t('chat.Booking failed'));
                }
              } catch {
                setError(t('chat.Connection error'));
              }
            });
            break;
          }

          case 'emergency':
            setMessages(prev => prev.map(m =>
              m.id === botId
                ? { ...m, content: data, intent: 'EMERGENCY', sources: [], isTyping: false }
                : m
            ));
            es.close(); esRef.current = null; setIsStreaming(false);
            break;

          case 'done':
            es.close(); esRef.current = null; setIsStreaming(false);
            break;

          case 'error':
            setError(data || t('chat.Generic error'));
            setMessages(prev => prev.filter(m => m.id !== botId));
            es.close(); esRef.current = null; setIsStreaming(false);
            break;
        }
      };

      es.onerror = () => {
        setError(t('chat.AI Connection error'));
        setMessages(prev => prev.filter(m => m.id !== botId));
        es.close(); esRef.current = null; setIsStreaming(false);
      };
    } catch (err) {
      setError('خطأ في الاتصال: ' + err.message);
      setMessages(prev => prev.filter(m => m.id !== botId));
      setIsStreaming(false);
    }
  }, [inputText, isStreaming, messages, user, navigate, sessionId, t]);

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); }
  };

  const handleVoiceCallEnd = useCallback((voiceRoomName) => {
    if (!voiceRoomName) return;
    setShowSplit(true);
    setSoapLoading(true);
    setSoapSummary('');
    fetch(`${CHATBOT_URL}/chat/soap`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ session_id: voiceRoomName }),
    })
      .then(r => r.json())
      .then(d => { setSoapSummary(d.soap || ''); setSoapLoading(false); })
      .catch(() => setSoapLoading(false));
  }, []);

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <div style={{ display: 'flex', height: '100%', maxHeight: '100%', overflow: 'hidden', position: 'relative' }}>

      {/* ── History Sidebar ── */}
      <AnimatePresence>
        {sidebarOpen && (
          <motion.div
            key="sidebar"
            initial={{ x: -280, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: -280, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 320, damping: 30 }}
            style={{
              width: 270, flexShrink: 0, background: '#fff', borderRight: '1px solid rgba(0,0,0,0.08)',
              display: 'flex', flexDirection: 'column', zIndex: 10, boxShadow: '4px 0 20px rgba(0,0,0,0.08)',
            }}>
            <div style={{ padding: '1rem', borderBottom: '1px solid rgba(0,0,0,0.07)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontWeight: 700, fontSize: '0.9rem', color: '#1a1a2e' }}>المحادثات السابقة</span>
              <button onClick={() => setSidebarOpen(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#888', display: 'flex' }}><X size={16} /></button>
            </div>
            <motion.button
              whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.98 }}
              onClick={startNewChat}
              style={{
                margin: '0.75rem', padding: '0.6rem', borderRadius: 12, border: '1.5px dashed rgba(0,102,204,0.35)',
                background: 'rgba(0,102,204,0.04)', color: '#0066cc', cursor: 'pointer',
                fontSize: '0.83rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.4rem', justifyContent: 'center',
              }}>
              <Plus size={14} /> محادثة جديدة
            </motion.button>
            <div style={{ flex: 1, overflowY: 'auto', padding: '0 0.75rem 0.75rem' }}>
              {chatHistory.length === 0 && (
                <div style={{ textAlign: 'center', color: '#bbb', fontSize: '0.78rem', marginTop: '2rem' }}>لا توجد محادثات سابقة</div>
              )}
              {chatHistory.map(sess => (
                <motion.div key={sess.id} whileHover={{ backgroundColor: 'rgba(0,102,204,0.05)' }}
                  onClick={() => loadSession(sess)}
                  style={{
                    padding: '0.65rem 0.75rem', borderRadius: 10, cursor: 'pointer', marginBottom: '0.3rem',
                    background: sess.id === sessionId ? 'rgba(0,102,204,0.08)' : 'transparent',
                    border: sess.id === sessionId ? '1px solid rgba(0,102,204,0.2)' : '1px solid transparent',
                    direction: 'rtl', position: 'relative',
                  }}>
                  <div style={{ fontSize: '0.82rem', fontWeight: 600, color: '#1a1a2e', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', paddingLeft: '1.4rem' }}>
                    {sess.title}
                  </div>
                  <div style={{ fontSize: '0.67rem', color: '#aaa', marginTop: '0.2rem' }}>
                    {new Date(sess.updatedAt).toLocaleDateString('ar-EG', { month: 'short', day: 'numeric' })}
                  </div>
                  <button
                    onClick={(e) => deleteSession(e, sess.id)}
                    style={{ position: 'absolute', left: 6, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: '#ddd', padding: 2 }}
                    onMouseEnter={e => e.currentTarget.style.color = '#e63946'}
                    onMouseLeave={e => e.currentTarget.style.color = '#ddd'}
                  ><Trash2 size={12} /></button>
                </motion.div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Main chat column ── */}
    <div style={{ flex: showSplit ? '0 0 50%' : 1, display: 'flex', flexDirection: 'column', height: '100%', maxHeight: '100%', overflow: 'hidden', transition: 'flex 0.35s ease' }}>

      {/* ── Header ── */}
      <div style={{
        background: bookingActive
          ? 'linear-gradient(135deg,#7c3aed,#4f46e5)'
          : 'linear-gradient(135deg,#0066cc 0%,#004fa3 50%,#00b386 100%)',
        padding: '1rem 1.5rem',
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        flexShrink: 0, borderRadius: '16px 16px 0 0',
        boxShadow: '0 4px 20px rgba(0,102,204,0.25)',
        transition: 'background 0.5s ease',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
          <div style={{
            width: 46, height: 46, borderRadius: '50%',
            background: 'rgba(255,255,255,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center',
            border: '2px solid rgba(255,255,255,0.4)',
          }}>
            {bookingActive ? <Calendar size={22} color="white" /> : <Sparkles size={22} color="white" />}
          </div>
          <div>
            <div style={{ color: 'white', fontWeight: 800, fontSize: '1.1rem' }}>
              {bookingActive ? t('chat.Book Appointment') : 'MediLink AI'}
            </div>
            <div style={{ color: 'rgba(255,255,255,0.82)', fontSize: '0.75rem', direction: 'rtl' }}>
              {bookingActive ? t('chat.Helps you book') : t('chat.Smart Medical Assistant')}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
          {isStreaming && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', color: 'rgba(255,255,255,0.8)', fontSize: '0.75rem', background: 'rgba(0,0,0,0.15)', padding: '0.3rem 0.7rem', borderRadius: 20 }}>
              <Loader2 size={13} style={{ animation: 'spin 1s linear infinite' }} /> {t('chat.Processing...')}
            </div>
          )}
          <VoiceCall onCallEnd={handleVoiceCallEnd} />
          <button onClick={() => setSidebarOpen(v => !v)} title="المحادثات السابقة" style={{
            background: sidebarOpen ? 'rgba(255,255,255,0.3)' : 'rgba(255,255,255,0.15)', border: 'none', borderRadius: '50%',
            width: 34, height: 34, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white',
          }}
            onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.3)'}
            onMouseLeave={e => e.currentTarget.style.background = sidebarOpen ? 'rgba(255,255,255,0.3)' : 'rgba(255,255,255,0.15)'}
          ><History size={15} /></button>
          <button onClick={startNewChat} title="محادثة جديدة" style={{
            background: 'rgba(255,255,255,0.15)', border: 'none', borderRadius: '50%',
            width: 34, height: 34, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white',
          }}
            onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.3)'}
            onMouseLeave={e => e.currentTarget.style.background = 'rgba(255,255,255,0.15)'}
          ><Plus size={15} /></button>
        </div>
      </div>

      {/* ── Model bar ── */}
      <div style={{
        background: 'rgba(255,255,255,0.9)', borderBottom: '1px solid rgba(0,0,0,0.07)',
        padding: '0.45rem 1.4rem', display: 'flex', gap: '0.5rem', alignItems: 'center', flexShrink: 0,
      }}>
        <span style={{ fontSize: '0.68rem', color: '#888' }}>Powered by</span>
        {[
          { label: 'Karnak-40B Q8', Icon: Brain, color: '#7c3aed' },
        ].map(({ label, Icon, color }) => (
          <span key={label} style={{
            padding: '0.2rem 0.55rem', borderRadius: 10,
            background: `${color}15`, color, fontSize: '0.66rem', fontWeight: 700,
            display: 'inline-flex', alignItems: 'center', gap: '0.25rem',
          }}>
            <Icon size={9} /> {label}
          </span>
        ))}
      </div>

      {/* ── Messages ── */}
      <div style={{
        flex: 1, overflowY: 'auto', padding: '1.25rem 1.5rem',
        scrollBehavior: 'smooth', background: 'linear-gradient(180deg,#f0f6ff 0%,#f5fff9 100%)',
      }}>
        {/* Quick prompts */}
        {messages.length === 1 && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 }}
            style={{ marginBottom: '1.25rem' }}>
            <div style={{ fontSize: '0.73rem', color: '#888', textAlign: 'right', marginBottom: '0.5rem', direction: 'rtl' }}>
              {t('chat.Common Questions:')}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
              {getQuickPrompts(t).map((q, i) => (
                <motion.button key={i} whileHover={{ scale: 1.01 }} whileTap={{ scale: 0.99 }}
                  onClick={() => sendMessage(q)}
                  style={{
                    background: 'rgba(255,255,255,0.9)', border: '1.5px solid rgba(0,102,204,0.15)',
                    borderRadius: 12, padding: '0.6rem 0.85rem', cursor: 'pointer',
                    fontSize: '0.83rem', color: '#1a1a2e', direction: 'rtl', textAlign: 'right', lineHeight: 1.5,
                  }}
                  onMouseEnter={e => { e.currentTarget.style.borderColor = '#0066cc'; e.currentTarget.style.background = 'rgba(0,102,204,0.05)'; }}
                  onMouseLeave={e => { e.currentTarget.style.borderColor = 'rgba(0,102,204,0.15)'; e.currentTarget.style.background = 'rgba(255,255,255,0.9)'; }}
                >{q}</motion.button>
              ))}
            </div>
          </motion.div>
        )}

        {messages.map(msg => (
          <Message key={msg.id} msg={msg} onBookingAction={(text) => sendMessage(text)} />
        ))}
        <div ref={messagesEndRef} />
      </div>

      {/* ── Error bar ── */}
      <AnimatePresence>
        {error && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
            style={{
              background: 'rgba(230,57,70,0.07)', borderTop: '1px solid rgba(230,57,70,0.2)',
              padding: '0.5rem 1.2rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexShrink: 0,
            }}>
            <span style={{ color: '#e63946', fontSize: '0.82rem', direction: 'rtl' }}>⚠️ {error}</span>
            <button onClick={() => setError('')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#e63946', fontSize: '1.2rem', lineHeight: 1 }}>×</button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Input ── */}
      <div style={{
        padding: '0.85rem 1.2rem 1rem', borderTop: '1px solid rgba(0,0,0,0.07)',
        flexShrink: 0, background: 'rgba(255,255,255,0.97)', borderRadius: '0 0 16px 16px',
      }}>
        <div style={{ display: 'flex', gap: '0.65rem', alignItems: 'flex-end' }}>
          <textarea
            ref={inputRef}
            rows={1}
            value={inputText}
            onChange={e => setInputText(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={isStreaming}
            placeholder={bookingActive ? t('chat.Type your reply here...') : t('chat.Type your question here...')}
            dir="rtl"
            style={{
              flex: 1, padding: '0.75rem 1rem', borderRadius: 14,
              border: '1.5px solid rgba(0,0,0,0.12)', background: 'rgba(0,0,0,0.02)',
              color: '#1a1a2e', fontSize: '0.92rem', resize: 'none',
              fontFamily: 'inherit', lineHeight: 1.55, direction: 'rtl', textAlign: 'right',
              maxHeight: 100, overflowY: 'auto', outline: 'none', transition: 'border-color 0.2s',
            }}
            onFocus={e => e.currentTarget.style.borderColor = bookingActive ? '#7c3aed' : '#0066cc'}
            onBlur={e => e.currentTarget.style.borderColor = 'rgba(0,0,0,0.12)'}
          />
          <motion.button
            onClick={() => sendMessage()}
            disabled={!inputText.trim() || isStreaming}
            whileHover={!inputText.trim() || isStreaming ? {} : { scale: 1.08 }}
            whileTap={!inputText.trim() || isStreaming ? {} : { scale: 0.94 }}
            style={{
              width: 46, height: 46, borderRadius: '50%', border: 'none', flexShrink: 0,
              background: (!inputText.trim() || isStreaming)
                ? 'rgba(0,0,0,0.1)'
                : bookingActive ? 'linear-gradient(135deg,#7c3aed,#4f46e5)' : 'linear-gradient(135deg,#0066cc,#00b386)',
              color: (!inputText.trim() || isStreaming) ? '#bbb' : 'white',
              cursor: (!inputText.trim() || isStreaming) ? 'not-allowed' : 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
              boxShadow: (!inputText.trim() || isStreaming) ? 'none' : '0 4px 14px rgba(0,102,204,0.4)',
              transition: 'all 0.2s',
            }}
          >
            {isStreaming ? <Loader2 size={18} style={{ animation: 'spin 1s linear infinite' }} /> : <Send size={18} />}
          </motion.button>
        </div>
        <p style={{ margin: '0.4rem 0 0', fontSize: '0.65rem', color: '#bbb', textAlign: 'center' }}>
          {t('chat.Emergency note')}
        </p>
      </div>

      <style>{`@keyframes spin { from { transform: rotate(0deg) } to { transform: rotate(360deg) } }`}</style>
    </div>

      {/* ── SOAP Split Panel ── */}
      {showSplit && (
        <SoapPanel
          summary={soapSummary}
          loading={soapLoading}
          onClose={() => { setShowSplit(false); setSoapSummary(''); }}
          onViewAppointments={() => navigate('/dashboard/appointments')}
        />
      )}
    </div>
  );
}
