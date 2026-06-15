import React, { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Search, ChevronLeft, Loader2, Droplets, Activity, MessageCircle } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { getPatients } from '../api'

export default function Patients() {
  const { token } = useAuth()
  const navigate  = useNavigate()
  const [patients, setPatients] = useState([])
  const [query,    setQuery]    = useState('')
  const [loading,  setLoading]  = useState(true)

  useEffect(() => {
    getPatients(token)
      .then(setPatients)
      .catch(console.error)
      .finally(() => setLoading(false))
  }, [token])

  const filtered = patients.filter(p =>
    p.name?.toLowerCase().includes(query.toLowerCase()) ||
    p.chronic_diseases?.includes(query) ||
    p.phone?.includes(query)
  )

  return (
    <div style={{ direction: 'rtl' }}>
      <h1 style={{ fontSize: '1.4rem', fontWeight: 800, color: '#1a1a2e', marginBottom: '1.25rem' }}>
        المرضى ({patients.length})
      </h1>

      {/* Search */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: '0.5rem',
        background: 'white', borderRadius: 12, padding: '0.6rem 1rem',
        boxShadow: '0 2px 8px rgba(0,0,0,0.05)', marginBottom: '1rem',
      }}>
        <Search size={16} color="#aaa" />
        <input
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder="ابحث بالاسم أو رقم الهاتف أو المرض..."
          style={{
            flex: 1, border: 'none', outline: 'none',
            fontSize: '0.88rem', color: '#1a1a2e', background: 'transparent',
          }}
        />
      </div>

      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '3rem' }}>
          <Loader2 size={28} style={{ animation: 'spin 1s linear infinite', color: '#0066cc' }} />
        </div>
      ) : filtered.length === 0 ? (
        <div style={{ textAlign: 'center', color: '#aaa', padding: '3rem', background: 'white', borderRadius: 14 }}>
          {query ? 'لا توجد نتائج' : 'لا يوجد مرضى مسجلين'}
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '0.75rem' }}>
          {filtered.map(p => (
            <div
              key={p.id}
              onClick={() => navigate(`/dashboard/patients/${p.id}`)}
              style={{
                background: 'white', borderRadius: 14, padding: '1rem',
                boxShadow: '0 2px 8px rgba(0,0,0,0.05)', cursor: 'pointer',
                border: '1px solid #f0f0f0', transition: 'all 0.15s',
              }}
              onMouseEnter={e => { e.currentTarget.style.boxShadow = '0 4px 16px rgba(0,102,204,0.12)'; e.currentTarget.style.borderColor = '#b3d1ff' }}
              onMouseLeave={e => { e.currentTarget.style.boxShadow = '0 2px 8px rgba(0,0,0,0.05)'; e.currentTarget.style.borderColor = '#f0f0f0' }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.65rem' }}>
                <div style={{
                  width: 44, height: 44, borderRadius: '50%', flexShrink: 0,
                  background: 'linear-gradient(135deg,#0066cc,#00b386)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  color: 'white', fontWeight: 700,
                }}>
                  {(p.name || '؟').charAt(0)}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: '0.92rem', color: '#1a1a2e' }}>{p.name}</div>
                  {p.phone && (
                    <div style={{ fontSize: '0.75rem', color: '#0066cc', direction: 'ltr', marginTop: 1 }}>{p.phone}</div>
                  )}
                </div>
                <ChevronLeft size={16} color="#ccc" />
              </div>

              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.5rem' }}>
                {p.blood_type && (
                  <Tag icon={<Droplets size={11} />} text={p.blood_type} color="#e63946" />
                )}
                {p.chronic_diseases && (
                  <Tag icon={<Activity size={11} />} text={p.chronic_diseases.split(',')[0]} color="#f59e0b" />
                )}
                {p.allergies && (
                  <Tag text={`⚠ ${p.allergies.split(',')[0]}`} color="#8b5cf6" />
                )}
              </div>
              <button
                onClick={e => { e.stopPropagation(); navigate('/dashboard/chat', { state: { patientName: p.name } }) }}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 5,
                  padding: '0.3rem 0.7rem', borderRadius: 8,
                  border: '1px solid #0066cc', background: '#f0f6ff',
                  color: '#0066cc', fontSize: '0.73rem', fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                <MessageCircle size={12} /> السؤال عن هذا المريض
              </button>
            </div>
          ))}
        </div>
      )}
      <style>{`@keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}`}</style>
    </div>
  )
}

function Tag({ icon, text, color }) {
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 3,
      padding: '2px 7px', borderRadius: 20, fontSize: '0.7rem', fontWeight: 600,
      background: `${color}18`, color,
    }}>
      {icon}{text}
    </span>
  )
}
