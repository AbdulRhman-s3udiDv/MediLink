import React, { useEffect, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { ArrowRight, Loader2, Droplets, Activity, AlertTriangle, Phone, Mail, Calendar, FileText } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { getPatientDetail } from '../api'

const STATUS_AR = {
  pending: 'قيد الانتظار', confirmed: 'مؤكد',
  completed: 'مكتمل', cancelled: 'ملغي', no_show: 'لم يحضر',
}
const STATUS_COLOR = {
  pending: '#f59e0b', confirmed: '#0066cc',
  completed: '#00b386', cancelled: '#e63946', no_show: '#888',
}

function Section({ title, children }) {
  return (
    <div style={{
      background: 'white', borderRadius: 14, padding: '1.25rem',
      boxShadow: '0 2px 8px rgba(0,0,0,0.05)', marginBottom: '1rem',
    }}>
      <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: '#1a1a2e', marginBottom: '0.9rem' }}>{title}</h3>
      {children}
    </div>
  )
}

function InfoRow({ label, value }) {
  if (!value) return null
  return (
    <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.4rem', fontSize: '0.85rem' }}>
      <span style={{ color: '#888', flexShrink: 0 }}>{label}:</span>
      <span style={{ color: '#1a1a2e', fontWeight: 600 }}>{value}</span>
    </div>
  )
}

export default function PatientDetail() {
  const { id } = useParams()
  const { token } = useAuth()
  const navigate  = useNavigate()
  const [patient, setPatient] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error,   setError]   = useState('')

  useEffect(() => {
    getPatientDetail(token, id)
      .then(setPatient)
      .catch(e => setError(e.message))
      .finally(() => setLoading(false))
  }, [token, id])

  if (loading) return (
    <div style={{ display: 'flex', justifyContent: 'center', padding: '3rem' }}>
      <Loader2 size={28} style={{ animation: 'spin 1s linear infinite', color: '#0066cc' }} />
      <style>{`@keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}`}</style>
    </div>
  )

  if (error) return (
    <div style={{ background: '#fff0f0', borderRadius: 14, padding: '1.5rem', color: '#c0392b', direction: 'rtl' }}>
      {error}
    </div>
  )

  if (!patient) return null

  return (
    <div style={{ direction: 'rtl', maxWidth: 720 }}>
      {/* Back button */}
      <button
        onClick={() => navigate(-1)}
        style={{
          display: 'flex', alignItems: 'center', gap: 6, marginBottom: '1.25rem',
          background: 'none', border: 'none', cursor: 'pointer',
          color: '#0066cc', fontSize: '0.85rem', fontWeight: 600,
        }}
      >
        <ArrowRight size={16} /> رجوع
      </button>

      {/* Patient header */}
      <div style={{
        background: 'linear-gradient(135deg,#0066cc,#00b386)',
        borderRadius: 16, padding: '1.5rem', marginBottom: '1rem',
        color: 'white',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <div style={{
            width: 60, height: 60, borderRadius: '50%',
            background: 'rgba(255,255,255,0.2)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: '1.5rem', fontWeight: 700,
          }}>
            {(patient.name || '؟').charAt(0)}
          </div>
          <div>
            <h1 style={{ fontSize: '1.3rem', fontWeight: 800 }}>{patient.name}</h1>
            <div style={{ display: 'flex', gap: '1rem', marginTop: 6, flexWrap: 'wrap', fontSize: '0.8rem', opacity: 0.85 }}>
              {patient.phone && <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><Phone size={12} /> {patient.phone}</span>}
              {patient.email && <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><Mail size={12} /> {patient.email}</span>}
            </div>
          </div>
        </div>
      </div>

      {/* Medical info */}
      <Section title="المعلومات الطبية">
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
          <InfoRow label="فصيلة الدم"    value={patient.blood_type} />
          <InfoRow label="أمراض مزمنة"  value={patient.chronic_diseases} />
          <InfoRow label="حساسية"        value={patient.allergies} />
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginTop: '0.75rem' }}>
          {patient.blood_type && (
            <span style={{ padding: '3px 10px', borderRadius: 20, background: '#ffe5e7', color: '#e63946', fontSize: '0.8rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 4 }}>
              <Droplets size={12} /> {patient.blood_type}
            </span>
          )}
          {patient.chronic_diseases && (
            <span style={{ padding: '3px 10px', borderRadius: 20, background: '#fff3cd', color: '#f59e0b', fontSize: '0.8rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 4 }}>
              <Activity size={12} /> {patient.chronic_diseases}
            </span>
          )}
          {patient.allergies && (
            <span style={{ padding: '3px 10px', borderRadius: 20, background: '#f3e8ff', color: '#8b5cf6', fontSize: '0.8rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 4 }}>
              <AlertTriangle size={12} /> {patient.allergies}
            </span>
          )}
        </div>
      </Section>

      {/* Appointments */}
      <Section title={`المواعيد معك (${patient.appointments?.length || 0})`}>
        {!patient.appointments?.length ? (
          <p style={{ color: '#aaa', fontSize: '0.85rem' }}>لا توجد مواعيد</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            {patient.appointments.map(a => {
              const dt = new Date(a.scheduled_at)
              const dateStr = dt.toLocaleDateString('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' })
              const timeStr = dt.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })
              const status = a.status || 'pending'
              return (
                <div key={a.id} style={{
                  display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                  padding: '0.65rem 0.9rem', borderRadius: 10, background: '#f8fafc',
                  border: '1px solid #f0f0f0', flexWrap: 'wrap', gap: '0.5rem',
                }}>
                  <div>
                    <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#1a1a2e', display: 'flex', alignItems: 'center', gap: 5 }}>
                      <Calendar size={13} color="#0066cc" /> {dateStr} — {timeStr}
                    </div>
                    {a.reason_for_visit && <div style={{ fontSize: '0.75rem', color: '#888', marginTop: 2 }}>{a.reason_for_visit}</div>}
                  </div>
                  <span style={{
                    padding: '2px 8px', borderRadius: 20, fontSize: '0.72rem', fontWeight: 600,
                    background: `${STATUS_COLOR[status]}18`, color: STATUS_COLOR[status],
                  }}>
                    {STATUS_AR[status] || status}
                  </span>
                </div>
              )
            })}
          </div>
        )}
      </Section>

      {/* Vital signs */}
      {patient.vitals?.length > 0 && (
        <Section title="العلامات الحيوية">
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            {patient.vitals.map((v, i) => (
              <div key={i} style={{
                display: 'flex', gap: '1rem', flexWrap: 'wrap',
                padding: '0.65rem 0.9rem', borderRadius: 10, background: '#f8fafc',
                fontSize: '0.82rem',
              }}>
                {v.systolic_bp && <span>ضغط: <b>{v.systolic_bp}/{v.diastolic_bp}</b> mmHg</span>}
                {v.heart_rate && <span>نبض: <b>{v.heart_rate}</b> bpm</span>}
                {v.temperature && <span>حرارة: <b>{v.temperature}°</b></span>}
                <span style={{ color: '#aaa', marginRight: 'auto' }}>{(v.created_at || '').slice(0, 10)}</span>
              </div>
            ))}
          </div>
        </Section>
      )}

      {/* Prescriptions */}
      {patient.prescriptions?.length > 0 && (
        <Section title="الوصفات الطبية">
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            {patient.prescriptions.map((p, i) => (
              <div key={i} style={{
                padding: '0.65rem 0.9rem', borderRadius: 10, background: '#f8fafc',
                borderRight: '3px solid #0066cc', fontSize: '0.82rem',
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontWeight: 600, color: '#1a1a2e' }}>
                  <FileText size={13} color="#0066cc" />
                  {p.diagnosis || 'وصفة طبية'}
                </div>
                <div style={{ color: '#aaa', fontSize: '0.75rem', marginTop: 2 }}>{(p.created_at || '').slice(0, 10)}</div>
              </div>
            ))}
          </div>
        </Section>
      )}

      <style>{`@keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}`}</style>
    </div>
  )
}
