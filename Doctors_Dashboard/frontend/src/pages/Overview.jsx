import React, { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Calendar, Users, Clock, CheckCircle, Loader2, ChevronLeft } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { getStats, getTodayAppointments } from '../api'

const STATUS_AR = {
  pending: 'قيد الانتظار', confirmed: 'مؤكد',
  completed: 'مكتمل', cancelled: 'ملغي', no_show: 'لم يحضر',
}
const STATUS_COLOR = {
  pending: '#f59e0b', confirmed: '#0066cc',
  completed: '#00b386', cancelled: '#e63946', no_show: '#888',
}

function StatCard({ icon: Icon, label, value, color }) {
  return (
    <div style={{
      background: 'white', borderRadius: 16, padding: '1.25rem',
      boxShadow: '0 2px 12px rgba(0,0,0,0.06)',
      display: 'flex', alignItems: 'center', gap: '1rem',
    }}>
      <div style={{
        width: 48, height: 48, borderRadius: 12, flexShrink: 0,
        background: `${color}18`, display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}>
        <Icon size={22} color={color} />
      </div>
      <div>
        <div style={{ fontSize: '1.6rem', fontWeight: 800, color: '#1a1a2e', lineHeight: 1 }}>{value}</div>
        <div style={{ fontSize: '0.78rem', color: '#888', marginTop: 3 }}>{label}</div>
      </div>
    </div>
  )
}

export default function Overview() {
  const { token, doctor } = useAuth()
  const navigate = useNavigate()
  const [stats,      setStats]      = useState(null)
  const [todayApts,  setTodayApts]  = useState([])
  const [loading,    setLoading]    = useState(true)

  useEffect(() => {
    Promise.all([getStats(token), getTodayAppointments(token)])
      .then(([s, t]) => { setStats(s); setTodayApts(t) })
      .catch(console.error)
      .finally(() => setLoading(false))
  }, [token])

  if (loading) return (
    <div style={{ display: 'flex', justifyContent: 'center', padding: '3rem' }}>
      <Loader2 size={28} style={{ animation: 'spin 1s linear infinite', color: '#0066cc' }} />
      <style>{`@keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}`}</style>
    </div>
  )

  const today = new Date().toLocaleDateString('ar-EG', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })

  return (
    <div style={{ direction: 'rtl' }}>
      {/* Header */}
      <div style={{ marginBottom: '1.5rem' }}>
        <h1 style={{ fontSize: '1.4rem', fontWeight: 800, color: '#1a1a2e' }}>
          أهلاً يا د. {doctor?.name} 👋
        </h1>
        <p style={{ color: '#888', fontSize: '0.85rem', marginTop: 4 }}>{today}</p>
      </div>

      {/* Stats */}
      {stats && (
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))',
          gap: '1rem', marginBottom: '1.5rem',
        }}>
          <StatCard icon={Calendar}     label="مواعيد اليوم"      value={stats.today_appointments}   color="#0066cc" />
          <StatCard icon={Users}        label="إجمالي المرضى"     value={stats.total_patients}        color="#00b386" />
          <StatCard icon={Clock}        label="قيد الانتظار"      value={stats.pending_appointments}  color="#f59e0b" />
          <StatCard icon={CheckCircle}  label="مؤكدة"             value={stats.confirmed_appointments} color="#8b5cf6" />
        </div>
      )}

      {/* Today's appointments */}
      <div style={{
        background: 'white', borderRadius: 16, padding: '1.25rem',
        boxShadow: '0 2px 12px rgba(0,0,0,0.06)',
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
          <h2 style={{ fontSize: '1rem', fontWeight: 700, color: '#1a1a2e' }}>
            مواعيد اليوم ({todayApts.length})
          </h2>
          <button
            onClick={() => navigate('/dashboard/appointments')}
            style={{
              background: 'none', border: 'none', cursor: 'pointer',
              color: '#0066cc', fontSize: '0.8rem', fontWeight: 600,
              display: 'flex', alignItems: 'center', gap: 2,
            }}
          >
            كل المواعيد <ChevronLeft size={14} />
          </button>
        </div>

        {todayApts.length === 0 ? (
          <p style={{ color: '#aaa', fontSize: '0.85rem', textAlign: 'center', padding: '1.5rem' }}>
            لا توجد مواعيد اليوم
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
            {todayApts.map(a => {
              const time = (a.scheduled_at || '').slice(11, 16)
              const status = a.status || 'pending'
              return (
                <div
                  key={a.id}
                  onClick={() => a.patient?.id && navigate(`/dashboard/patients/${a.patient.id}`)}
                  style={{
                    display: 'flex', alignItems: 'center', gap: '0.75rem',
                    padding: '0.75rem', borderRadius: 10,
                    background: '#f8fafc', cursor: a.patient?.id ? 'pointer' : 'default',
                    border: '1px solid #f0f0f0', transition: 'background 0.15s',
                  }}
                  onMouseEnter={e => e.currentTarget.style.background = '#f0f6ff'}
                  onMouseLeave={e => e.currentTarget.style.background = '#f8fafc'}
                >
                  <div style={{
                    width: 40, height: 40, borderRadius: '50%', flexShrink: 0,
                    background: 'linear-gradient(135deg,#0066cc,#00b386)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    color: 'white', fontWeight: 700, fontSize: '0.9rem',
                  }}>
                    {(a.patient?.name || '؟').charAt(0)}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: '0.88rem', color: '#1a1a2e' }}>
                      {a.patient?.name || 'مريض'}
                    </div>
                    <div style={{ fontSize: '0.75rem', color: '#888', marginTop: 1 }}>
                      {a.reason || 'استشارة عامة'}
                    </div>
                  </div>
                  <div style={{ textAlign: 'left', flexShrink: 0 }}>
                    <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#0066cc' }}>{time}</div>
                    <div style={{
                      fontSize: '0.7rem', fontWeight: 600, marginTop: 2,
                      color: STATUS_COLOR[status] || '#888',
                    }}>
                      {STATUS_AR[status] || status}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
      <style>{`@keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}`}</style>
    </div>
  )
}
