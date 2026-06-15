import React, { useState, useRef, useEffect, useCallback } from 'react'
import { useLocation } from 'react-router-dom'
import { Send, Loader2, Bot, Trash2, FileText } from 'lucide-react'
import { useAuth } from '../context/AuthContext'

const SESSION_KEY = 'doctor_chat_session'

function getSessionId() {
  let id = sessionStorage.getItem(SESSION_KEY)
  if (!id) {
    id = `doc_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
    sessionStorage.setItem(SESSION_KEY, id)
  }
  return id
}

// Detect and parse SOAP block from message content
function parseSoap(content) {
  const start = content.indexOf('[SOAP_START]')
  const end   = content.indexOf('[SOAP_END]')
  if (start === -1 || end === -1) return { hasSoap: false, before: content, soap: '', after: '' }
  return {
    hasSoap: true,
    before: content.slice(0, start).trim(),
    soap:   content.slice(start + 12, end).trim(),
    after:  content.slice(end + 10).trim(),
  }
}

function SoapBlock({ text }) {
  const sections = []
  const lines = text.split('\n')
  let current = null
  for (const line of lines) {
    // Match header with or without surrounding ** (backend strips asterisks)
    const headMatch = line.trim().match(/^\*{0,2}([SOAP])\s*[—–-]\s*(.+?):\s*\*{0,2}$/)
    if (headMatch) {
      if (current) sections.push(current)
      current = { key: headMatch[1], title: headMatch[2].trim(), lines: [] }
    } else if (current && line.trim()) {
      current.lines.push(line.replace(/\*\*/g, '').trim())
    }
  }
  if (current) sections.push(current)

  const colors = { S: '#0066cc', O: '#00b386', A: '#f59e0b', P: '#8b5cf6' }

  return (
    <div style={{
      background: '#f8fafc', border: '1.5px solid #e0e8f0', borderRadius: 14,
      overflow: 'hidden', marginTop: 4,
      boxShadow: '0 2px 12px rgba(0,102,204,0.08)',
    }}>
      <div style={{
        background: 'linear-gradient(135deg,#0066cc,#00b386)',
        padding: '0.6rem 1rem', display: 'flex', alignItems: 'center', gap: 7,
      }}>
        <FileText size={15} color="white" />
        <span style={{ color: 'white', fontWeight: 700, fontSize: '0.85rem' }}>تقرير SOAP</span>
      </div>
      {sections.map(sec => (
        <div key={sec.key} style={{
          borderBottom: '1px solid #e8eef4', padding: '0.75rem 1rem',
        }}>
          <div style={{
            display: 'flex', alignItems: 'center', gap: 6, marginBottom: '0.35rem',
          }}>
            <span style={{
              width: 22, height: 22, borderRadius: 6, flexShrink: 0,
              background: colors[sec.key] || '#888',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              color: 'white', fontWeight: 800, fontSize: '0.7rem',
            }}>
              {sec.key}
            </span>
            <span style={{ fontWeight: 700, fontSize: '0.82rem', color: '#1a1a2e' }}>
              {sec.title}
            </span>
          </div>
          <div style={{ fontSize: '0.83rem', color: '#444', lineHeight: 1.7, paddingRight: 28 }}>
            {sec.lines.length ? sec.lines.map((l, i) => <div key={i}>{l}</div>) : '—'}
          </div>
        </div>
      ))}
    </div>
  )
}

function BotMessage({ content }) {
  const { hasSoap, before, soap, after } = parseSoap(content)
  return (
    <div>
      {before && <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{before}</p>}
      {hasSoap && <SoapBlock text={soap} />}
      {after && <p style={{ margin: '0.4rem 0 0', whiteSpace: 'pre-wrap' }}>{after}</p>}
    </div>
  )
}

export default function DoctorChat() {
  const { token, doctor } = useAuth()
  const location = useLocation()

  const [messages,  setMessages]  = useState([{
    id: 'welcome', role: 'bot',
    content: `أهلاً يا د. ${doctor?.name || ''}! أنا مساعدك الذكي. اسألني عن مواعيدك أو تفاصيل مرضاك أو اطلب مني SOAP report لأي مريض.`,
  }])
  const [input,     setInput]     = useState('')
  const [streaming, setStreaming] = useState(false)
  const bottomRef  = useRef(null)
  const sessionId  = useRef(getSessionId())
  const sentInitial = useRef(false)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  // Auto-send when navigated here with a patient name
  useEffect(() => {
    const patientName = location.state?.patientName
    if (patientName && !sentInitial.current) {
      sentInitial.current = true
      setTimeout(() => sendMessage(`اسألني عن المريض ${patientName}`), 400)
    }
  }, [location.state])

  const clearChat = () => {
    const newId = `doc_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
    sessionStorage.setItem(SESSION_KEY, newId)
    sessionId.current = newId
    sentInitial.current = false
    setMessages([{
      id: 'welcome', role: 'bot',
      content: `أهلاً من جديد يا د. ${doctor?.name || ''}! ازاي أقدر أساعدك؟`,
    }])
    setStreaming(false)
    setInput('')
  }

  const sendMessage = useCallback((overrideQuery) => {
    const q = (overrideQuery ?? input).trim()
    if (!q || streaming) return
    if (!overrideQuery) setInput('')

    const userMsgId = `u_${Date.now()}`
    const botMsgId  = `b_${Date.now()}`

    setMessages(prev => [
      ...prev,
      { id: userMsgId, role: 'user', content: q },
      { id: botMsgId,  role: 'bot',  content: '', isTyping: true },
    ])
    setStreaming(true)

    const url = `/doctor/chat/stream?query=${encodeURIComponent(q)}&session_id=${sessionId.current}`;

    (async () => {
      try {
        const resp = await fetch(url, { headers: { Authorization: `Bearer ${token}` } })
        if (!resp.ok) throw new Error(await resp.text())
        const reader = resp.body.getReader()
        const dec    = new TextDecoder()
        let buf = ''

        while (true) {
          const { value, done } = await reader.read()
          if (done) break
          buf += dec.decode(value, { stream: true })
          const lines = buf.split('\n')
          buf = lines.pop()
          for (const line of lines) {
            if (!line.startsWith('data: ')) continue
            const raw = line.slice(6).trim()
            if (!raw || raw === '[DONE]') continue
            try {
              const evt = JSON.parse(raw)
              if (evt.type === 'token') {
                setMessages(prev => prev.map(m =>
                  m.id === botMsgId
                    ? { ...m, content: (m.content || '') + evt.data, isTyping: false }
                    : m
                ))
              } else if (evt.type === 'arabic') {
                setMessages(prev => prev.map(m =>
                  m.id === botMsgId ? { ...m, content: evt.data, isTyping: false } : m
                ))
              } else if (evt.type === 'done') {
                setStreaming(false)
              } else if (evt.type === 'error') {
                setMessages(prev => prev.map(m =>
                  m.id === botMsgId ? { ...m, content: `خطأ: ${evt.data}`, isTyping: false } : m
                ))
                setStreaming(false)
              }
            } catch { }
          }
        }
        setStreaming(false)
      } catch (e) {
        setMessages(prev => prev.map(m =>
          m.id === botMsgId ? { ...m, content: `تعذّر الاتصال: ${e.message}`, isTyping: false } : m
        ))
        setStreaming(false)
      }
    })()
  }, [input, streaming, token])

  const handleKey = e => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage() }
  }

  return (
    <div style={{
      direction: 'rtl', display: 'flex', flexDirection: 'column',
      height: 'calc(100vh - 3rem)', maxWidth: 700, margin: '0 auto',
    }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0 0 1rem' }}>
        <div>
          <h1 style={{ fontSize: '1.3rem', fontWeight: 800, color: '#1a1a2e' }}>المساعد الذكي</h1>
          <p style={{ color: '#888', fontSize: '0.78rem', marginTop: 2 }}>اسألني عن مواعيدك ومرضاك أو اطلب SOAP report</p>
        </div>
        <button onClick={clearChat} style={{
          background: '#f8fafc', border: '1px solid #e0e0e0', borderRadius: 10,
          padding: '0.45rem 0.75rem', cursor: 'pointer', color: '#888',
          display: 'flex', alignItems: 'center', gap: 5, fontSize: '0.8rem',
        }}>
          <Trash2 size={14} /> مسح
        </button>
      </div>

      {/* Messages */}
      <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.75rem', paddingBottom: '0.75rem' }}>
        {messages.map(msg => (
          <div key={msg.id} style={{
            display: 'flex', gap: '0.6rem',
            flexDirection: msg.role === 'user' ? 'row-reverse' : 'row',
            alignItems: 'flex-end',
          }}>
            {msg.role === 'bot' && (
              <div style={{
                width: 32, height: 32, borderRadius: '50%', flexShrink: 0,
                background: 'linear-gradient(135deg,#0066cc,#00b386)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>
                <Bot size={16} color="white" />
              </div>
            )}
            <div style={{
              maxWidth: '78%', padding: '0.65rem 0.9rem', borderRadius: 14,
              background: msg.role === 'user' ? 'linear-gradient(135deg,#0066cc,#00b386)' : 'white',
              color: msg.role === 'user' ? 'white' : '#1a1a2e',
              fontSize: '0.88rem', lineHeight: 1.55,
              boxShadow: '0 2px 8px rgba(0,0,0,0.06)',
              borderBottomRightRadius: msg.role === 'user' ? 4 : 14,
              borderBottomLeftRadius:  msg.role === 'bot'  ? 4 : 14,
            }}>
              {msg.isTyping && !msg.content
                ? <span style={{ display: 'flex', gap: 3 }}>
                    {[0,1,2].map(i => (
                      <span key={i} style={{
                        width: 6, height: 6, borderRadius: '50%', background: '#0066cc',
                        display: 'inline-block', animation: `bounce 1.2s ${i*0.2}s infinite`,
                      }} />
                    ))}
                  </span>
                : msg.role === 'bot'
                  ? <BotMessage content={msg.content} />
                  : msg.content
              }
            </div>
          </div>
        ))}
        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <div style={{
        display: 'flex', gap: '0.5rem', alignItems: 'center',
        background: 'white', borderRadius: 14, padding: '0.6rem',
        boxShadow: '0 -2px 12px rgba(0,0,0,0.06)',
      }}>
        <input
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={handleKey}
          disabled={streaming}
          placeholder='مثلاً: "عندي كام موعد النهارده؟" أو "اعمللي SOAP لـ [اسم المريض]"'
          style={{ flex: 1, border: 'none', outline: 'none', fontSize: '0.88rem', background: 'transparent', color: '#1a1a2e' }}
        />
        <button
          onClick={() => sendMessage()}
          disabled={!input.trim() || streaming}
          style={{
            width: 40, height: 40, borderRadius: 10, border: 'none',
            background: (!input.trim() || streaming) ? '#f0f0f0' : 'linear-gradient(135deg,#0066cc,#00b386)',
            color: (!input.trim() || streaming) ? '#aaa' : 'white',
            cursor: (!input.trim() || streaming) ? 'not-allowed' : 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
          }}
        >
          {streaming ? <Loader2 size={16} style={{ animation: 'spin 1s linear infinite' }} /> : <Send size={16} />}
        </button>
      </div>

      <style>{`
        @keyframes spin   { from{transform:rotate(0deg)} to{transform:rotate(360deg)} }
        @keyframes bounce { 0%,80%,100%{transform:scale(0)} 40%{transform:scale(1)} }
      `}</style>
    </div>
  )
}
