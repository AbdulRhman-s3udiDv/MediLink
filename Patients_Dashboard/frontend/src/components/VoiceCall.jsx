import React, { useState, useCallback, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Phone, PhoneOff, Mic, MicOff, Loader2, X } from 'lucide-react';
import {
  LiveKitRoom,
  RoomAudioRenderer,
  useConnectionState,
  useLocalParticipant,
  useParticipants,
  useRoomContext,
} from '@livekit/components-react';
import { ConnectionState, RoomEvent, Track } from 'livekit-client';
import { supabase } from '../supabaseClient';

// ── Animated orb (ChatGPT-style) ──────────────────────────────────────────────

function VoiceOrb({ agentSpeaking, userSpeaking, isConnected }) {
  return (
    <div style={{ position: 'relative', width: 200, height: 200, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>

      {/* Outer glow rings — only when agent speaks */}
      {agentSpeaking && [0, 1, 2].map(i => (
        <motion.div
          key={i}
          animate={{ scale: [1, 1.6 + i * 0.25, 1], opacity: [0.25, 0, 0.25] }}
          transition={{ duration: 1.6, delay: i * 0.28, repeat: Infinity, ease: 'easeOut' }}
          style={{
            position: 'absolute',
            width: 130, height: 130, borderRadius: '50%',
            background: `radial-gradient(circle, rgba(0,${102 + i * 30},204,0.35), rgba(0,179,134,0.1))`,
            filter: 'blur(12px)',
          }}
        />
      ))}

      {/* Core blob */}
      <motion.div
        animate={
          agentSpeaking
            ? {
                scale:        [1, 1.18, 0.93, 1.22, 0.9, 1.14, 1],
                borderRadius: ['50%', '42% 58% 56% 44%', '58% 42% 44% 56%', '48% 52% 54% 46%', '50%'],
              }
            : userSpeaking
            ? {
                scale:        [1, 1.06, 0.97, 1.09, 1],
                borderRadius: ['50%', '52% 48% 52% 48%', '48% 52% 48% 52%', '50%'],
              }
            : {
                scale:        [1, 1.035, 1],
                borderRadius: ['50%', '51% 49% 51% 49%', '50%'],
              }
        }
        transition={{
          duration:   agentSpeaking ? 0.75 : userSpeaking ? 1.1 : 2.8,
          repeat:     Infinity,
          ease:       'easeInOut',
          times:      agentSpeaking ? [0, 0.15, 0.3, 0.5, 0.65, 0.8, 1] : undefined,
        }}
        style={{
          width: 130, height: 130,
          background: isConnected
            ? 'radial-gradient(circle at 38% 32%, #5aaeff, #0066cc 45%, #007a5e 75%, #00b386)'
            : 'radial-gradient(circle at 38% 32%, #94a3b8, #64748b)',
          boxShadow: agentSpeaking
            ? '0 0 50px rgba(0,102,204,0.65), 0 0 100px rgba(0,179,134,0.25), inset 0 0 30px rgba(255,255,255,0.1)'
            : isConnected
            ? '0 0 25px rgba(0,102,204,0.35), inset 0 0 20px rgba(255,255,255,0.08)'
            : '0 0 10px rgba(0,0,0,0.2)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}
      >
        {/* Inner waveform bars — visible when connected and not agent speaking */}
        {isConnected && (
          <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
            {[0.5, 1, 0.65, 1.3, 0.45, 1, 0.6].map((h, i) => (
              <motion.div
                key={i}
                animate={{
                  scaleY: agentSpeaking
                    ? [h, h * 3.5, h * 0.5, h * 2.8, h]
                    : userSpeaking
                    ? [h, h * 2, h]
                    : [h, h * 1.4, h],
                }}
                transition={{
                  duration:   agentSpeaking ? 0.5 + i * 0.07 : 1.2 + i * 0.15,
                  delay:      i * 0.06,
                  repeat:     Infinity,
                  ease:       'easeInOut',
                }}
                style={{
                  width: 3, height: 18, borderRadius: 3,
                  background: 'rgba(255,255,255,0.75)',
                  transformOrigin: 'center',
                }}
              />
            ))}
          </div>
        )}
      </motion.div>
    </div>
  );
}

// ── Single transcript bubble ───────────────────────────────────────────────────

function TranscriptBubble({ item }) {
  const isUser = item.role === 'user';
  return (
    <motion.div
      initial={{ opacity: 0, y: 8, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.2 }}
      style={{
        display: 'flex',
        flexDirection: isUser ? 'row-reverse' : 'row',
        alignItems: 'flex-end', gap: 6,
        marginBottom: 8, direction: 'rtl',
      }}
    >
      {!isUser && (
        <div style={{
          width: 26, height: 26, borderRadius: '50%', flexShrink: 0,
          background: 'linear-gradient(135deg,#0066cc,#00b386)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: '0.7rem',
        }}>🩺</div>
      )}
      <div style={{
        maxWidth: '78%',
        padding: '0.45rem 0.75rem',
        borderRadius: isUser ? '14px 4px 14px 14px' : '4px 14px 14px 14px',
        background: isUser
          ? 'linear-gradient(135deg,#0066cc,#00b386)'
          : 'rgba(255,255,255,0.1)',
        color: 'white',
        fontSize: '0.82rem',
        lineHeight: 1.55,
        opacity: item.final ? 1 : 0.65,
        fontStyle: item.final ? 'normal' : 'italic',
        backdropFilter: 'blur(4px)',
        border: isUser ? 'none' : '1px solid rgba(255,255,255,0.12)',
      }}>
        {item.text}
      </div>
    </motion.div>
  );
}

// ── Compact booking widget (dark theme, fits in 340px voice panel) ────────────

function VoiceBookingWidget({ widget, roomName, onUpdate }) {
  const { type, data = {} } = widget;
  const [loading, setLoading] = useState(false);
  const step = data.step || '';

  // Tap handler: advance booking state via chatbot stream endpoint
  const handleAction = async (value) => {
    if (!roomName) return;
    setLoading(true);
    try {
      const res = await fetch(
        `/chat/stream?query=${encodeURIComponent(value)}&session_id=${encodeURIComponent(roomName)}`
      );
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      while (true) {
        const { value: chunk, done } = await reader.read();
        if (done) break;
        buf += dec.decode(chunk, { stream: true });
        const lines = buf.split('\n');
        buf = lines.pop();
        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          const raw = line.slice(6).trim();
          if (!raw || raw === '[DONE]') continue;
          try {
            const evt = JSON.parse(raw);
            if (evt.type === 'booking_step') onUpdate({ type: 'booking_step', data: evt.data });
            else if (evt.type === 'booking_ready') onUpdate({ type: 'booking_ready', data: evt.data });
          } catch {}
        }
      }
    } catch {}
    setLoading(false);
  };

  // Styles
  const container = { margin: '0 0.9rem 0.6rem', direction: 'rtl' };
  const sectionLabel = { color: 'rgba(255,255,255,0.4)', fontSize: '0.68rem', marginBottom: 6, fontWeight: 600 };
  const chipBtn = {
    padding: '0.4rem 0.7rem', borderRadius: 10,
    border: '1px solid rgba(90,174,255,0.3)',
    background: 'rgba(90,174,255,0.1)', color: 'rgba(255,255,255,0.82)',
    cursor: loading ? 'not-allowed' : 'pointer',
    fontSize: '0.77rem', fontWeight: 600,
  };
  const rowBtn = {
    ...chipBtn, display: 'flex', justifyContent: 'space-between',
    alignItems: 'center', padding: '0.5rem 0.75rem', width: '100%',
    marginBottom: 5, borderRadius: 10,
  };

  if (type === 'confirmed') {
    const s = data.summary || {};
    return (
      <motion.div
        initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
        style={{
          ...container, padding: '0.75rem',
          background: 'rgba(0,179,134,0.12)',
          border: '1px solid rgba(0,179,134,0.3)',
          borderRadius: 12,
        }}>
        <div style={{ color: '#00b386', fontSize: '0.8rem', fontWeight: 700, marginBottom: 6 }}>
          ✅ تم الحجز بنجاح
        </div>
        {s.doctor   && <div style={{ color: 'rgba(255,255,255,0.7)', fontSize: '0.75rem' }}>مع {s.doctor}</div>}
        {s.date_ar  && <div style={{ color: 'rgba(255,255,255,0.55)', fontSize: '0.72rem', marginTop: 2 }}>{s.date_ar} — {s.time}</div>}
        {s.specialty && <div style={{ color: 'rgba(255,255,255,0.45)', fontSize: '0.7rem', marginTop: 2 }}>{s.specialty}</div>}
      </motion.div>
    );
  }

  if (step === 'pick_specialty') return (
    <div style={container}>
      <div style={sectionLabel}>اختار التخصص:</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
        {(data.specialties || []).map(sp => (
          <button key={sp.id} style={chipBtn} disabled={loading} onClick={() => handleAction(sp.name)}>
            {sp.name}
          </button>
        ))}
      </div>
    </div>
  );

  if (step === 'show_doctors') return (
    <div style={container}>
      <div style={sectionLabel}>اختار الدكتور:</div>
      {(data.doctors || []).map((doc, i) => (
        <button key={doc.id} style={rowBtn} disabled={loading} onClick={() => handleAction(`${i + 1}`)}>
          <span style={{ fontSize: '0.82rem' }}>{doc.name}</span>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 1 }}>
            {doc.rating && <span style={{ fontSize: '0.64rem', color: '#f59e0b' }}>★ {Number(doc.rating).toFixed(1)}</span>}
            {doc.fee    && <span style={{ fontSize: '0.7rem',  color: '#00b386' }}>{doc.fee} جنيه</span>}
          </div>
        </button>
      ))}
    </div>
  );

  if (step === 'ask_time_pref') {
    const opts = [
      { label: '🌅 الصبح', value: 'الصبح' },
      { label: '☀️ الضهر', value: 'الضهر' },
      { label: '🌙 المساء', value: 'المساء' },
      { label: '📅 أقرب موعد', value: 'أقرب موعد' },
    ];
    return (
      <div style={container}>
        <div style={sectionLabel}>اختار الوقت:</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
          {opts.map(o => (
            <button key={o.value} style={chipBtn} disabled={loading} onClick={() => handleAction(o.value)}>
              {o.label}
            </button>
          ))}
        </div>
      </div>
    );
  }

  if (step === 'show_slots') return (
    <div style={container}>
      <div style={sectionLabel}>اختار الموعد:</div>
      {(data.slots || []).map((slot, i) => (
        <button key={i} style={rowBtn} disabled={loading} onClick={() => handleAction(`${i + 1}`)}>
          <span style={{ fontSize: '0.73rem', color: 'rgba(255,255,255,0.7)' }}>{slot.date_ar}</span>
          <span style={{ color: '#5aaeff', fontFamily: 'monospace', fontWeight: 700, fontSize: '0.82rem' }}>{slot.time}</span>
        </button>
      ))}
    </div>
  );

  if (step === 'confirm') {
    const { doctor_name, specialty, slot, doctor_fee } = data;
    return (
      <div style={{
        ...container, padding: '0.75rem',
        background: 'rgba(90,174,255,0.07)',
        border: '1px solid rgba(90,174,255,0.2)', borderRadius: 12,
      }}>
        <div style={{ color: 'rgba(255,255,255,0.45)', fontSize: '0.68rem', fontWeight: 600, marginBottom: 8 }}>
          تأكيد الحجز
        </div>
        {[
          ['الدكتور', doctor_name],
          ['التخصص', specialty],
          ['الموعد', slot ? `${slot.date_ar} — ${slot.time}` : ''],
          ['الرسوم', doctor_fee ? `${doctor_fee} جنيه` : ''],
        ].filter(([, v]) => v).map(([k, v]) => (
          <div key={k} style={{
            display: 'flex', justifyContent: 'space-between',
            fontSize: '0.78rem', color: 'rgba(255,255,255,0.75)', marginBottom: 4,
          }}>
            <span>{v}</span>
            <span style={{ color: 'rgba(255,255,255,0.38)' }}>{k}</span>
          </div>
        ))}
        <button
          onClick={() => handleAction('تأكيد')}
          disabled={loading}
          style={{
            width: '100%', marginTop: 10, padding: '0.55rem',
            background: loading
              ? 'rgba(0,102,204,0.3)'
              : 'linear-gradient(135deg,#0066cc,#00b386)',
            border: 'none', borderRadius: 8, color: 'white', fontWeight: 700,
            fontSize: '0.82rem', cursor: loading ? 'not-allowed' : 'pointer',
          }}>
          {loading ? '...' : 'تأكيد الحجز ✓'}
        </button>
      </div>
    );
  }

  return null;
}

// ── Inner call UI (rendered inside LiveKitRoom) ───────────────────────────────

function CallUI({ onEnd, roomName }) {
  const connectionState      = useConnectionState();
  const { localParticipant } = useLocalParticipant();
  const participants         = useParticipants();
  const room                 = useRoomContext();
  const [muted, setMuted]    = useState(false);
  const [transcript, setTranscript] = useState([]);
  const [bookingWidget, setBookingWidget] = useState(null);
  const scrollRef            = useRef(null);
  const bookingReadyRef      = useRef(false); // prevent double booking creation

  const isConnected   = connectionState === ConnectionState.Connected;
  const isConnecting  = connectionState === ConnectionState.Connecting ||
                        connectionState === ConnectionState.Reconnecting;
  const agentJoined   = participants.some(p => !p.isLocal);
  // agentSpeaking via isSpeaking — used only for visuals (has ~1-2s trailing debounce)
  const agentSpeaking = participants.some(p => !p.isLocal && p.isSpeaking);
  const userSpeaking  = localParticipant?.isSpeaking || false;

  const getRawMicTrack = useCallback(() => {
    return localParticipant
      ?.getTrackPublication(Track.Source.Microphone)
      ?.track?.mediaStreamTrack ?? null;
  }, [localParticipant]);

  // Enable mic once when the room connects
  useEffect(() => {
    if (isConnected && localParticipant) {
      localParticipant.setMicrophoneEnabled(true).catch(() => {});
    }
  }, [isConnected, localParticipant]);

  // Safety: re-enable mic track every 3s if something silently muted it
  useEffect(() => {
    if (!isConnected || !localParticipant) return;
    const id = setInterval(() => {
      if (muted) return; // user intentionally muted — don't override
      const mt = localParticipant
        .getTrackPublication(Track.Source.Microphone)
        ?.track?.mediaStreamTrack;
      if (mt && !mt.enabled) mt.enabled = true;
    }, 3000);
    return () => clearInterval(id);
  }, [isConnected, localParticipant, muted]);

  // Receive transcription segments from both user (STT) and agent (TranscriptSync)
  useEffect(() => {
    if (!room) return;
    const handler = (segments, participant) => {
      const role = (participant?.identity === localParticipant?.identity) ? 'user' : 'agent';
      if (role === 'user') return;
      segments.forEach(seg => {
        if (!seg.text?.trim()) return;
        setTranscript(prev => {
          const idx = prev.findIndex(t => t.id === seg.id);
          const item = { id: seg.id, text: seg.text, role, final: seg.final };
          if (idx >= 0) {
            const next = [...prev]; next[idx] = item; return next;
          }
          return [...prev, item];
        });
      });
    };
    room.on(RoomEvent.TranscriptionReceived, handler);
    return () => room.off(RoomEvent.TranscriptionReceived, handler);
  }, [room, localParticipant]);

  // DataChannel: receive booking widget data from the Python voice agent
  useEffect(() => {
    if (!room) return;
    const handler = (payload, _participant, _kind, topic) => {
      if (topic && topic !== 'booking') return;
      try {
        const parsed = JSON.parse(new TextDecoder().decode(payload));
        if (parsed.type === 'booking_step') {
          setBookingWidget(parsed);
          bookingReadyRef.current = false;
        } else if (parsed.type === 'booking_ready') {
          setBookingWidget(parsed);
        }
      } catch {}
    };
    room.on(RoomEvent.DataReceived, handler);
    return () => room.off(RoomEvent.DataReceived, handler);
  }, [room]);

  // When booking_ready arrives: create the appointment
  useEffect(() => {
    if (bookingWidget?.type !== 'booking_ready') return;
    if (bookingReadyRef.current) return;
    bookingReadyRef.current = true;
    const bdata = bookingWidget.data || {};
    (async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) return;
        const res = await fetch('/api/appointments/book', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({
            auth_user_id: session.user.id,
            doctor_id:    bdata.doctor_id,
            scheduled_at: bdata.scheduled_at,
            reason:       bdata.reason || 'استشارة طبية',
            full_name:    session.user.user_metadata?.full_name || '',
            email:        session.user.email || '',
          }),
        });
        if (res.ok) {
          setBookingWidget({ type: 'confirmed', summary: bdata.summary || {} });
        }
      } catch {}
    })();
  }, [bookingWidget]);

  // Auto-scroll
  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [transcript, bookingWidget]);

  const toggleMute = useCallback(() => {
    const mt = getRawMicTrack();
    if (!mt) return;
    mt.enabled = muted; // true = un-mute, false = mute
    setMuted(m => !m);
  }, [getRawMicTrack, muted]);

  const statusText = isConnecting     ? 'جاري الاتصال...'
    : !agentJoined                    ? 'في انتظار د. كرنك...'
    : agentSpeaking                   ? 'يتكلم...'
    : userSpeaking                    ? 'بيسمعك...'
    :                                   'متصل';

  const statusColor = !isConnected    ? '#f59e0b'
    : agentSpeaking                   ? '#00b386'
    : userSpeaking                    ? '#5aaeff'
    :                                   '#94a3b8';

  return (
    <div style={{
      display: 'flex', flexDirection: 'column', height: '100%',
      background: 'linear-gradient(180deg, #0d1b2a 0%, #1a2a3a 100%)',
    }}>
      {/* Orb + status */}
      <div style={{
        display: 'flex', flexDirection: 'column', alignItems: 'center',
        padding: '1.5rem 1rem 0.75rem', gap: '0.5rem', flexShrink: 0,
      }}>
        {isConnecting ? (
          <div style={{ width: 200, height: 200, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Loader2 size={48} color="#0066cc" style={{ animation: 'spin 1s linear infinite' }} />
          </div>
        ) : (
          <VoiceOrb agentSpeaking={agentSpeaking} userSpeaking={userSpeaking} isConnected={isConnected} />
        )}

        <div style={{ textAlign: 'center' }}>
          <div style={{ color: 'white', fontWeight: 800, fontSize: '1rem', direction: 'rtl' }}>د. كرنك</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 5, justifyContent: 'center', marginTop: 4 }}>
            <motion.span
              animate={isConnected ? { opacity: [1, 0.2, 1] } : { opacity: 1 }}
              transition={{ duration: 1.3, repeat: Infinity }}
              style={{ width: 6, height: 6, borderRadius: '50%', background: statusColor, display: 'inline-block' }}
            />
            <span style={{ color: statusColor, fontSize: '0.75rem', fontWeight: 600 }}>{statusText}</span>
          </div>
        </div>
      </div>

      {/* Transcript */}
      <div
        ref={scrollRef}
        style={{
          flex: 1, overflowY: 'auto', padding: '0.75rem 0.9rem',
          borderTop: '1px solid rgba(255,255,255,0.07)',
        }}
      >
        {transcript.length === 0 && !bookingWidget ? (
          <p style={{ textAlign: 'center', color: '#334155', fontSize: '0.76rem', marginTop: '1.5rem' }}>
            المحادثة ستظهر هنا...
          </p>
        ) : (
          transcript.map(item => <TranscriptBubble key={item.id} item={item} />)
        )}
        {bookingWidget && (
          <VoiceBookingWidget
            widget={bookingWidget}
            roomName={roomName}
            onUpdate={setBookingWidget}
          />
        )}
      </div>

      {/* Controls */}
      <div style={{
        display: 'flex', justifyContent: 'center', alignItems: 'center',
        gap: '1.5rem', padding: '0.85rem 1rem',
        borderTop: '1px solid rgba(255,255,255,0.07)', flexShrink: 0,
      }}>
        <button
          onClick={toggleMute}
          disabled={!isConnected}
          style={{
            width: 44, height: 44, borderRadius: '50%', border: 'none',
            background: muted ? 'rgba(230,57,70,0.25)' : 'rgba(255,255,255,0.08)',
            color: muted ? '#e63946' : 'rgba(255,255,255,0.6)',
            cursor: isConnected ? 'pointer' : 'default',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            opacity: isConnected ? 1 : 0.35,
          }}>
          {muted ? <MicOff size={17} /> : <Mic size={17} />}
        </button>

        <motion.button
          whileHover={{ scale: 1.06 }} whileTap={{ scale: 0.93 }}
          onClick={onEnd}
          style={{
            width: 54, height: 54, borderRadius: '50%', border: 'none',
            background: 'linear-gradient(135deg,#e63946,#c1121f)',
            color: 'white', cursor: 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            boxShadow: '0 4px 18px rgba(230,57,70,0.45)',
          }}>
          <PhoneOff size={20} />
        </motion.button>

        {/* Placeholder to balance layout */}
        <div style={{ width: 44 }} />
      </div>

      <RoomAudioRenderer />
    </div>
  );
}

// ── Main component ─────────────────────────────────────────────────────────────

export default function VoiceCall({ onCallEnd }) {
  const [open, setOpen]           = useState(false);
  const [token, setToken]         = useState('');
  const [serverUrl, setServerUrl] = useState('');
  const [roomName, setRoomName]   = useState('');
  const [loading, setLoading]     = useState(false);
  const [error, setError]         = useState('');

  const fetchToken = useCallback(async () => {
    setLoading(true);
    setError('');
    // Ensure mic permission before connecting — catches silent browser denials
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach(t => t.stop());
    } catch {
      setError('الرجاء السماح باستخدام الميكروفون في إعدادات المتصفح');
      setLoading(false);
      return;
    }
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const patientId  = session?.user?.id || '';
      const authHeader = session?.access_token ? `Bearer ${session.access_token}` : '';

      const res = await fetch(
        `/voice/token?patient_id=${encodeURIComponent(patientId)}`,
        { headers: { Authorization: authHeader } },
      );
      if (!res.ok) throw new Error(`${res.status}: ${await res.text()}`);
      const data = await res.json();
      setToken(data.token);
      setServerUrl(data.livekit_url);
      setRoomName(data.room_name || '');
      setOpen(true);
    } catch (e) {
      setError(`تعذّر بدء المكالمة: ${e.message}`);
    } finally {
      setLoading(false);
    }
  }, []);

  const endCall = useCallback(() => {
    if (roomName && onCallEnd) onCallEnd(roomName);
    setOpen(false);
    setToken('');
    setServerUrl('');
    setRoomName('');
  }, [roomName, onCallEnd]);

  return (
    <>
      {/* ── Trigger button (lives in chat header) ── */}
      <motion.button
        whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.94 }}
        onClick={loading || open ? undefined : fetchToken}
        style={{
          display: 'flex', alignItems: 'center', gap: '0.45rem',
          padding: '0.5rem 1rem', borderRadius: 24,
          background: open
            ? 'linear-gradient(135deg,#00b386,#0066cc)'
            : 'linear-gradient(135deg,#0066cc,#00b386)',
          color: 'white', border: 'none',
          cursor: loading || open ? 'default' : 'pointer',
          fontSize: '0.8rem', fontWeight: 700, direction: 'rtl',
          boxShadow: open
            ? '0 0 0 2px rgba(255,255,255,0.55), 0 3px 12px rgba(0,102,204,0.35)'
            : '0 3px 12px rgba(0,102,204,0.3)',
          opacity: open ? 0.85 : 1,
        }}
      >
        {loading
          ? <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} />
          : <Phone size={14} />}
        {loading ? 'جاري الاتصال...' : open ? 'مكالمة نشطة' : 'مكالمة صوتية'}
      </motion.button>

      {error && (
        <div style={{ color: '#e63946', fontSize: '0.7rem', marginTop: 3, direction: 'rtl' }}>
          ⚠️ {error}
        </div>
      )}

      {/* ── Right-side voice panel (slides in, chat stays visible) ── */}
      <AnimatePresence>
        {open && token && serverUrl && (
          <motion.div
            key="voice-panel"
            initial={{ x: '100%', opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: '100%', opacity: 0 }}
            transition={{ type: 'spring', stiffness: 280, damping: 28 }}
            style={{
              position: 'fixed', top: 0, right: 0, bottom: 0,
              width: 340, zIndex: 500,
              boxShadow: '-12px 0 40px rgba(0,0,0,0.45)',
              display: 'flex', flexDirection: 'column',
              overflow: 'hidden',
            }}
          >
            {/* Panel header */}
            <div style={{
              padding: '0.75rem 1rem',
              background: '#0d1b2a',
              display: 'flex', justifyContent: 'space-between', alignItems: 'center',
              borderBottom: '1px solid rgba(255,255,255,0.07)',
              flexShrink: 0,
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <div style={{
                  width: 8, height: 8, borderRadius: '50%',
                  background: open ? '#00b386' : '#f59e0b',
                  boxShadow: open ? '0 0 6px #00b386' : 'none',
                }} />
                <span style={{ color: 'white', fontWeight: 800, fontSize: '0.85rem' }}>
                  مكالمة صوتية — MediLink
                </span>
              </div>
              <button
                onClick={endCall}
                style={{
                  background: 'rgba(255,255,255,0.08)', border: 'none',
                  borderRadius: '50%', width: 28, height: 28,
                  cursor: 'pointer', color: 'rgba(255,255,255,0.7)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}
              >
                <X size={14} />
              </button>
            </div>

            {/* LiveKit room fills rest of panel */}
            <div style={{ flex: 1, overflow: 'hidden' }}>
              <LiveKitRoom
                token={token}
                serverUrl={serverUrl}
                connect={true}
                audio={true}
                video={false}
                onDisconnected={endCall}
                onError={(err) => setError(err.message)}
                style={{ height: '100%' }}
                options={{
                  adaptiveStream: true,
                  dynacast: true,
                  audioCaptureDefaults: {
                    echoCancellation: true,
                    noiseSuppression: true,
                    autoGainControl: true,
                  },
                }}
              >
                <CallUI onEnd={endCall} roomName={roomName} />
              </LiveKitRoom>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <style>{`@keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}`}</style>
    </>
  );
}
