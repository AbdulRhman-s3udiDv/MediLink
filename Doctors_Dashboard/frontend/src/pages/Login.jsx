import React, { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { Stethoscope, Eye, EyeOff, ChevronDown, Loader2 } from 'lucide-react'
import { fetchDoctors, login } from '../api'
import { useAuth } from '../context/AuthContext'

const SPEC_AR = {
  Cardiology: 'القلب والأوعية الدموية',
  Neurology: 'المخ والأعصاب',
  Orthopedics: 'جراحة العظام',
  Dermatology: 'الجلدية',
  Pediatrics: 'طب الأطفال',
  Gynecology: 'النساء والتوليد',
  ENT: 'الأنف والأذن والحنجرة',
  Ophthalmology: 'طب العيون',
  Psychiatry: 'الطب النفسي',
  Gastroenterology: 'الجهاز الهضمي',
  Urology: 'المسالك البولية',
  Endocrinology: 'الغدد الصماء والسكر',
  Pulmonology: 'الصدر والجهاز التنفسي',
  'Internal Medicine': 'الباطنة والأمراض العامة',
  'General Surgery': 'الجراحة العامة',
}
const specAr = s => SPEC_AR[s] || s

export default function Login() {
  const { login: ctxLogin, token } = useAuth()
  const navigate = useNavigate()
  const [doctors,      setDoctors]      = useState([])
  const [selectedDoc,  setSelectedDoc]  = useState(null)
  const [password,     setPassword]     = useState('')
  const [showPass,     setShowPass]     = useState(false)
  const [loading,      setLoading]      = useState(false)
  const [loadingDocs,  setLoadingDocs]  = useState(true)
  const [error,        setError]        = useState('')
  const [dropdownOpen, setDropdownOpen] = useState(false)

  useEffect(() => {
    if (token) navigate('/dashboard', { replace: true })
  }, [token])

  useEffect(() => {
    fetchDoctors()
      .then(setDoctors)
      .catch(() => setError('تعذّر تحميل قائمة الأطباء'))
      .finally(() => setLoadingDocs(false))
  }, [])

  const handleSubmit = async e => {
    e.preventDefault()
    if (!selectedDoc) { setError('اختار دكتورك الأول'); return }
    setLoading(true)
    setError('')
    try {
      const data = await login(selectedDoc.id, password)
      ctxLogin(data.token, data.doctor)
      navigate('/dashboard')
    } catch (err) {
      try { setError(JSON.parse(err.message).detail || err.message) }
      catch { setError(err.message) }
    } finally {
      setLoading(false)
    }
  }

  return (
    <div style={{
      minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center',
      background: 'linear-gradient(135deg, #0066cc 0%, #00b386 100%)',
      padding: '1rem',
    }}>
      <div style={{
        background: 'white', borderRadius: 24, padding: '2.5rem 2rem',
        width: '100%', maxWidth: 420,
        boxShadow: '0 24px 60px rgba(0,0,0,0.18)',
        direction: 'rtl',
      }}>
        {/* Logo */}
        <div style={{ textAlign: 'center', marginBottom: '2rem' }}>
          <div style={{
            width: 72, height: 72, borderRadius: '50%',
            background: 'linear-gradient(135deg,#0066cc,#00b386)',
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
            marginBottom: '0.75rem',
            boxShadow: '0 8px 24px rgba(0,102,204,0.3)',
          }}>
            <Stethoscope size={34} color="white" />
          </div>
          <h1 style={{ fontSize: '1.5rem', fontWeight: 800, color: '#1a1a2e' }}>MediLink</h1>
          <p style={{ color: '#666', fontSize: '0.85rem', marginTop: 4 }}>لوحة تحكم الأطباء</p>
        </div>

        {error && (
          <div style={{
            background: '#fff0f0', border: '1px solid #ffcccc', borderRadius: 8,
            padding: '0.65rem 0.9rem', marginBottom: '1rem',
            color: '#c0392b', fontSize: '0.82rem',
          }}>
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {/* Doctor picker */}
          <div>
            <label style={{ fontSize: '0.8rem', fontWeight: 600, color: '#444', display: 'block', marginBottom: 6 }}>
              اختار اسمك
            </label>
            <div style={{ position: 'relative' }}>
              <button
                type="button"
                onClick={() => setDropdownOpen(o => !o)}
                style={{
                  width: '100%', padding: '0.7rem 1rem', borderRadius: 10,
                  border: '1.5px solid #ddd', background: 'white',
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  cursor: 'pointer', fontSize: '0.88rem', color: selectedDoc ? '#1a1a2e' : '#999',
                }}
              >
                <span>
                  {loadingDocs ? 'جاري التحميل...' : selectedDoc
                    ? `د. ${selectedDoc.name} — ${specAr(selectedDoc.specialization)}`
                    : 'اختار اسمك من القائمة'}
                </span>
                {loadingDocs
                  ? <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} />
                  : <ChevronDown size={14} />
                }
              </button>

              {dropdownOpen && (
                <div style={{
                  position: 'absolute', top: 'calc(100% + 4px)', left: 0, right: 0, zIndex: 100,
                  background: 'white', borderRadius: 10, border: '1.5px solid #ddd',
                  boxShadow: '0 8px 24px rgba(0,0,0,0.12)', maxHeight: 220, overflowY: 'auto',
                }}>
                  {doctors.map(d => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => { setSelectedDoc(d); setDropdownOpen(false) }}
                      style={{
                        width: '100%', padding: '0.65rem 1rem', border: 'none', background: 'none',
                        textAlign: 'right', cursor: 'pointer', fontSize: '0.85rem',
                        color: '#1a1a2e', borderBottom: '1px solid #f0f0f0',
                        transition: 'background 0.15s',
                      }}
                      onMouseEnter={e => e.currentTarget.style.background = '#f5f9ff'}
                      onMouseLeave={e => e.currentTarget.style.background = 'none'}
                    >
                      <span style={{ fontWeight: 600 }}>د. {d.name}</span>
                      <span style={{ color: '#666', marginRight: 6, fontSize: '0.78rem' }}>
                        — {specAr(d.specialization)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Password */}
          <div>
            <label style={{ fontSize: '0.8rem', fontWeight: 600, color: '#444', display: 'block', marginBottom: 6 }}>
              كلمة المرور
            </label>
            <div style={{ position: 'relative' }}>
              <input
                type={showPass ? 'text' : 'password'}
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="••••••••"
                required
                style={{
                  width: '100%', padding: '0.7rem 2.5rem 0.7rem 1rem', borderRadius: 10,
                  border: '1.5px solid #ddd', fontSize: '0.9rem', outline: 'none',
                  direction: 'ltr', textAlign: 'left',
                }}
              />
              <button
                type="button"
                onClick={() => setShowPass(s => !s)}
                style={{
                  position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)',
                  background: 'none', border: 'none', cursor: 'pointer', color: '#888',
                }}
              >
                {showPass ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading || !password || !selectedDoc}
            style={{
              width: '100%', padding: '0.8rem', borderRadius: 12, border: 'none',
              background: (loading || !password || !selectedDoc)
                ? '#ccc'
                : 'linear-gradient(135deg,#0066cc,#00b386)',
              color: 'white', fontWeight: 700, fontSize: '0.95rem',
              cursor: (loading || !password || !selectedDoc) ? 'not-allowed' : 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
              marginTop: 4,
            }}
          >
            {loading && <Loader2 size={16} style={{ animation: 'spin 1s linear infinite' }} />}
            {loading ? 'جاري تسجيل الدخول...' : 'دخول'}
          </button>
        </form>
      </div>
      <style>{`@keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}`}</style>
    </div>
  )
}
