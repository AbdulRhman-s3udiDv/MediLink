import React, { useEffect, useState, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { Loader2, Filter, ChevronLeft, MessageCircle } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { getAppointments, updateAppointmentStatus } from '../api'

const STATUS_AR = {
  pending: 'قيد الانتظار', confirmed: 'مؤكد',
  completed: 'مكتمل', cancelled: 'ملغي', no_show: 'لم يحضر',
}
const STATUS_COLOR = {
  pending: '#f59e0b', confirmed: '#0066cc',
  completed: '#00b386', cancelled: '#e63946', no_show: '#888',
}

export default function Appointments() {
  const { token } = useAuth()
  const navigate = useNavigate()
  const [appointments, setAppointments] = useState([])
  const [loading,      setLoading]      = useState(true)
  const [dateFilter,   setDateFilter]   = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [updating,     setUpdating]     = useState(null)

  const load = useCallback(() => {
    setLoading(true)
    getAppointments(token, { date: dateFilter, status: statusFilter })
      .then(setAppointments)
      .catch(console.error)
      .finally(() => setLoading(false))
  }, [token, dateFilter, statusFilter])

  useEffect(() => { load() }, [load])

  const changeStatus = async (id, status) => {
    setUpdating(id)
    try {
      await updateAppointmentStatus(token, id, status)
      setAppointments(prev => prev.map(a => a.id === id ? { ...a, status } : a))
    } catch (e) {
      alert(e.message)
    } finally {
      setUpdating(null)
    }
  }

  return (
    <div style={{ direction: 'rtl' }}>
      <h1 style={{ fontSize: '1.4rem', fontWeight: 800, color: '#1a1a2e', marginBottom: '1.25rem' }}>
        المواعيد
      </h1>

      {/* Filters */}
      <div style={{
        background: 'white', borderRadius: 14, padding: '1rem', marginBottom: '1rem',
        boxShadow: '0 2px 8px rgba(0,0,0,0.05)',
        display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center',
      }}>
        <Filter size={16} color="#888" />
        <input
          type="date"
          value={dateFilter}
          onChange={e => setDateFilter(e.target.value)}
          style={{
            padding: '0.45rem 0.8rem', borderRadius: 8, border: '1.5px solid #e0e0e0',
            fontSize: '0.85rem', cursor: 'pointer',
          }}
        />
        <select
          value={statusFilter}
          onChange={e => setStatusFilter(e.target.value)}
          style={{
            padding: '0.45rem 0.8rem', borderRadius: 8, border: '1.5px solid #e0e0e0',
            fontSize: '0.85rem', cursor: 'pointer', background: 'white',
          }}
        >
          <option value="">كل الحالات</option>
          {Object.entries(STATUS_AR).map(([v, l]) => (
            <option key={v} value={v}>{l}</option>
          ))}
        </select>
        {(dateFilter || statusFilter) && (
          <button
            onClick={() => { setDateFilter(''); setStatusFilter('') }}
            style={{
              padding: '0.45rem 0.8rem', borderRadius: 8, border: '1px solid #e0e0e0',
              fontSize: '0.8rem', cursor: 'pointer', background: 'none', color: '#666',
            }}
          >
            مسح الفلتر
          </button>
        )}
      </div>

      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '3rem' }}>
          <Loader2 size={28} style={{ animation: 'spin 1s linear infinite', color: '#0066cc' }} />
        </div>
      ) : appointments.length === 0 ? (
        <div style={{
          background: 'white', borderRadius: 14, padding: '3rem',
          textAlign: 'center', color: '#aaa', fontSize: '0.9rem',
          boxShadow: '0 2px 8px rgba(0,0,0,0.05)',
        }}>
          لا توجد مواعيد
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          {appointments.map(a => {
            const dt = new Date(a.scheduled_at)
            const dateStr = dt.toLocaleDateString('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' })
            const timeStr = dt.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })
            const status = a.status || 'pending'

            return (
              <div key={a.id} style={{
                background: 'white', borderRadius: 14, padding: '1rem',
                boxShadow: '0 2px 8px rgba(0,0,0,0.05)',
                borderRight: `4px solid ${STATUS_COLOR[status] || '#ccc'}`,
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.5rem' }}>
                  {/* Left: patient info */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                    <div style={{
                      width: 44, height: 44, borderRadius: '50%', flexShrink: 0,
                      background: 'linear-gradient(135deg,#0066cc,#00b386)',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      color: 'white', fontWeight: 700,
                    }}>
                      {(a.patient?.name || '؟').charAt(0)}
                    </div>
                    <div>
                      <button
                        onClick={() => a.patient?.id && navigate(`/dashboard/patients/${a.patient.id}`)}
                        style={{
                          background: 'none', border: 'none', cursor: 'pointer',
                          fontWeight: 700, fontSize: '0.9rem', color: '#1a1a2e',
                          display: 'flex', alignItems: 'center', gap: 4, padding: 0,
                        }}
                      >
                        {a.patient?.name || 'مريض'} <ChevronLeft size={13} color="#0066cc" />
                      </button>
                      <div style={{ fontSize: '0.75rem', color: '#888', marginTop: 2 }}>
                        {a.reason || 'استشارة عامة'}
                      </div>
                      {a.patient?.phone && (
                        <div style={{ fontSize: '0.75rem', color: '#0066cc', marginTop: 1, direction: 'ltr' }}>
                          {a.patient.phone}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Right: date + status */}
                  <div style={{ textAlign: 'left' }}>
                    <div style={{ fontSize: '0.82rem', fontWeight: 600, color: '#1a1a2e' }}>{dateStr}</div>
                    <div style={{ fontSize: '0.8rem', color: '#0066cc', fontWeight: 700 }}>{timeStr}</div>
                    <div style={{
                      display: 'inline-block', marginTop: 4, padding: '2px 8px',
                      borderRadius: 20, fontSize: '0.72rem', fontWeight: 600,
                      background: `${STATUS_COLOR[status]}18`, color: STATUS_COLOR[status],
                    }}>
                      {STATUS_AR[status] || status}
                    </div>
                  </div>
                </div>

                {/* Ask about patient */}
                {a.patient?.name && (
                  <div style={{ marginTop: '0.6rem' }}>
                    <button
                      onClick={() => navigate('/dashboard/chat', { state: { patientName: a.patient.name } })}
                      style={{
                        display: 'inline-flex', alignItems: 'center', gap: 5,
                        padding: '0.35rem 0.75rem', borderRadius: 8,
                        border: '1px solid #0066cc', background: '#f0f6ff',
                        color: '#0066cc', fontSize: '0.75rem', fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      <MessageCircle size={13} /> السؤال عن هذا المريض
                    </button>
                  </div>
                )}

                {/* Status actions */}
                {status !== 'completed' && status !== 'cancelled' && (
                  <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.75rem', flexWrap: 'wrap' }}>
                    {status === 'pending' && (
                      <ActionBtn id={a.id} action="confirmed" label="تأكيد" color="#0066cc" updating={updating} onChange={changeStatus} />
                    )}
                    {(status === 'pending' || status === 'confirmed') && (
                      <>
                        <ActionBtn id={a.id} action="completed" label="مكتمل" color="#00b386" updating={updating} onChange={changeStatus} />
                        <ActionBtn id={a.id} action="no_show" label="لم يحضر" color="#888" updating={updating} onChange={changeStatus} />
                        <ActionBtn id={a.id} action="cancelled" label="إلغاء" color="#e63946" updating={updating} onChange={changeStatus} />
                      </>
                    )}
                  </div>
                )}

                {a.notes && (
                  <div style={{
                    marginTop: '0.65rem', padding: '0.5rem 0.75rem', borderRadius: 8,
                    background: '#f8fafc', fontSize: '0.78rem', color: '#555',
                    borderRight: '3px solid #0066cc',
                  }}>
                    {a.notes}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
      <style>{`@keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}`}</style>
    </div>
  )
}

function ActionBtn({ id, action, label, color, updating, onChange }) {
  return (
    <button
      onClick={() => onChange(id, action)}
      disabled={updating === id}
      style={{
        padding: '0.35rem 0.75rem', borderRadius: 8, border: `1px solid ${color}`,
        background: 'none', color, fontSize: '0.75rem', fontWeight: 600,
        cursor: updating === id ? 'wait' : 'pointer', opacity: updating === id ? 0.6 : 1,
      }}
    >
      {updating === id ? '...' : label}
    </button>
  )
}
