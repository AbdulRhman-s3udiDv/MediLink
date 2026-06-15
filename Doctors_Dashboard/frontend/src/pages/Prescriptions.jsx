import React, { useEffect, useState, useCallback } from 'react'
import { Plus, Trash2, Loader2, AlertTriangle, CheckCircle, ChevronDown, Pill } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { getPatients } from '../api'

const FREQ_OPTIONS = [
  { value: 1, label: 'مرة واحدة يومياً' },
  { value: 2, label: 'مرتين يومياً' },
  { value: 3, label: '3 مرات يومياً' },
  { value: 4, label: '4 مرات يومياً' },
  { value: 0, label: 'عند الحاجة' },
]

const DURATION_OPTIONS = [
  '3 أيام', '5 أيام', '7 أيام', '10 أيام', '14 يوم',
  '21 يوم', 'شهر', 'شهرين', '3 أشهر', 'مستمر',
]

function emptyMed() {
  return { id: Date.now(), name: '', dose: '', frequency: 2, duration: '7 أيام' }
}

export default function Prescriptions() {
  const { token } = useAuth()

  const [patients,     setPatients]     = useState([])
  const [selectedPat,  setSelectedPat]  = useState(null)
  const [dropdownOpen, setDropdownOpen] = useState(false)
  const [patSearch,    setPatSearch]    = useState('')
  const [diagnosis,    setDiagnosis]    = useState('')
  const [meds,         setMeds]         = useState([emptyMed()])
  const [loading,      setLoading]      = useState(false)
  const [loadingPats,  setLoadingPats]  = useState(true)
  const [success,      setSuccess]      = useState(false)
  const [error,        setError]        = useState('')

  // Previous prescriptions for selected patient
  const [prevPresc,    setPrevPresc]    = useState([])
  const [loadingPresc, setLoadingPresc] = useState(false)

  useEffect(() => {
    getPatients(token)
      .then(setPatients)
      .catch(console.error)
      .finally(() => setLoadingPats(false))
  }, [token])

  useEffect(() => {
    if (!selectedPat) { setPrevPresc([]); return }
    setLoadingPresc(true)
    fetch(`/doctor/prescriptions/patient/${selectedPat.id}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(r => r.json())
      .then(setPrevPresc)
      .catch(console.error)
      .finally(() => setLoadingPresc(false))
  }, [selectedPat, token])

  const filteredPats = patients.filter(p =>
    p.name?.includes(patSearch) || p.phone?.includes(patSearch)
  )

  const addMed = () => setMeds(m => [...m, emptyMed()])
  const removeMed = id => setMeds(m => m.filter(x => x.id !== id))
  const updateMed = (id, field, val) =>
    setMeds(m => m.map(x => x.id === id ? { ...x, [field]: val } : x))

  const handleSubmit = async e => {
    e.preventDefault()
    if (!selectedPat) { setError('اختار مريض الأول'); return }
    const validMeds = meds.filter(m => m.name.trim())
    if (!validMeds.length) { setError('أضف دواء واحد على الأقل'); return }

    setLoading(true)
    setError('')
    try {
      const resp = await fetch('/doctor/prescriptions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ patient_id: selectedPat.id, diagnosis, medications: validMeds }),
      })
      if (!resp.ok) {
        const d = await resp.json()
        throw new Error(d.detail || 'حدث خطأ')
      }
      setSuccess(true)
      setMeds([emptyMed()])
      setDiagnosis('')
      // Reload prescriptions
      fetch(`/doctor/prescriptions/patient/${selectedPat.id}`, {
        headers: { Authorization: `Bearer ${token}` },
      }).then(r => r.json()).then(setPrevPresc).catch(() => {})
      setTimeout(() => setSuccess(false), 3000)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div style={{ direction: 'rtl', maxWidth: 780 }}>
      <h1 style={{ fontSize: '1.4rem', fontWeight: 800, color: '#1a1a2e', marginBottom: '1.5rem' }}>
        كتابة وصفة طبية
      </h1>

      <form onSubmit={handleSubmit}>
        {/* Patient selector */}
        <Card title="اختار المريض">
          <div style={{ position: 'relative' }}>
            <button
              type="button"
              onClick={() => setDropdownOpen(o => !o)}
              style={{
                width: '100%', padding: '0.7rem 1rem', borderRadius: 10,
                border: '1.5px solid #dde', background: 'white',
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                cursor: 'pointer', fontSize: '0.9rem',
                color: selectedPat ? '#1a1a2e' : '#aaa',
              }}
            >
              <span>
                {loadingPats ? 'جاري التحميل...' :
                 selectedPat ? selectedPat.name :
                 'اختار اسم المريض'}
              </span>
              <ChevronDown size={15} />
            </button>

            {dropdownOpen && (
              <div style={{
                position: 'absolute', top: 'calc(100% + 4px)', left: 0, right: 0, zIndex: 100,
                background: 'white', borderRadius: 12, border: '1.5px solid #dde',
                boxShadow: '0 8px 24px rgba(0,0,0,0.1)', maxHeight: 260, overflow: 'hidden',
                display: 'flex', flexDirection: 'column',
              }}>
                <div style={{ padding: '0.5rem' }}>
                  <input
                    autoFocus
                    value={patSearch}
                    onChange={e => setPatSearch(e.target.value)}
                    placeholder="بحث بالاسم أو الهاتف..."
                    style={{
                      width: '100%', padding: '0.5rem 0.75rem', borderRadius: 8,
                      border: '1px solid #eee', outline: 'none', fontSize: '0.85rem',
                    }}
                  />
                </div>
                <div style={{ overflowY: 'auto', flex: 1 }}>
                  {filteredPats.map(p => (
                    <button
                      key={p.id} type="button"
                      onClick={() => { setSelectedPat(p); setDropdownOpen(false); setPatSearch('') }}
                      style={{
                        width: '100%', padding: '0.6rem 1rem', border: 'none',
                        background: selectedPat?.id === p.id ? '#f0f6ff' : 'none',
                        textAlign: 'right', cursor: 'pointer', fontSize: '0.87rem', color: '#1a1a2e',
                        borderBottom: '1px solid #f5f5f5',
                      }}
                    >
                      <span style={{ fontWeight: 600 }}>{p.name}</span>
                      {p.phone && <span style={{ color: '#aaa', marginRight: 8, fontSize: '0.78rem', direction: 'ltr' }}>{p.phone}</span>}
                    </button>
                  ))}
                  {!filteredPats.length && (
                    <p style={{ textAlign: 'center', color: '#aaa', padding: '1rem', fontSize: '0.85rem' }}>لا نتائج</p>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Allergy warning */}
          {selectedPat?.allergies && (
            <div style={{
              marginTop: '0.75rem', padding: '0.65rem 0.9rem', borderRadius: 10,
              background: '#fff3cd', border: '1px solid #ffc107',
              display: 'flex', alignItems: 'flex-start', gap: 8,
            }}>
              <AlertTriangle size={17} color="#e65c00" style={{ flexShrink: 0, marginTop: 1 }} />
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.82rem', color: '#7a3e00' }}>
                  تحذير: المريض عنده حساسية من:
                </div>
                <div style={{ fontSize: '0.85rem', color: '#7a3e00', marginTop: 2 }}>
                  {selectedPat.allergies}
                </div>
              </div>
            </div>
          )}

          {selectedPat?.chronic_diseases && (
            <div style={{
              marginTop: '0.5rem', padding: '0.55rem 0.9rem', borderRadius: 10,
              background: '#e8f4fd', border: '1px solid #90cdf4',
              display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.82rem', color: '#1e5a8a',
            }}>
              <span style={{ fontWeight: 700, flexShrink: 0 }}>أمراض مزمنة:</span>
              <span>{selectedPat.chronic_diseases}</span>
            </div>
          )}
        </Card>

        {/* Diagnosis */}
        <Card title="التشخيص (اختياري)">
          <input
            value={diagnosis}
            onChange={e => setDiagnosis(e.target.value)}
            placeholder="مثلاً: التهاب حلق حاد، ضغط الدم المرتفع..."
            style={{
              width: '100%', padding: '0.7rem 1rem', borderRadius: 10,
              border: '1.5px solid #dde', fontSize: '0.9rem', outline: 'none',
            }}
          />
        </Card>

        {/* Medications */}
        <Card title="الأدوية">
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {meds.map((med, idx) => (
              <div key={med.id} style={{
                background: '#f8fafc', borderRadius: 12, padding: '1rem',
                border: '1px solid #e8eef4', position: 'relative',
              }}>
                <div style={{
                  display: 'flex', alignItems: 'center', gap: 6, marginBottom: '0.75rem',
                }}>
                  <div style={{
                    width: 26, height: 26, borderRadius: '50%',
                    background: 'linear-gradient(135deg,#0066cc,#00b386)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
                  }}>
                    <Pill size={13} color="white" />
                  </div>
                  <span style={{ fontWeight: 700, fontSize: '0.85rem', color: '#1a1a2e' }}>
                    دواء {idx + 1}
                  </span>
                  {meds.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeMed(med.id)}
                      style={{
                        marginRight: 'auto', background: 'none', border: 'none',
                        cursor: 'pointer', color: '#e63946', display: 'flex', alignItems: 'center',
                      }}
                    >
                      <Trash2 size={15} />
                    </button>
                  )}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem' }}>
                  <Field label="اسم الدواء" required>
                    <input
                      value={med.name}
                      onChange={e => updateMed(med.id, 'name', e.target.value)}
                      placeholder="مثلاً: Amoxicillin 500mg"
                      required
                      style={inputStyle}
                    />
                  </Field>

                  <Field label="الجرعة">
                    <input
                      value={med.dose}
                      onChange={e => updateMed(med.id, 'dose', e.target.value)}
                      placeholder="مثلاً: حبة واحدة / 5ml"
                      style={inputStyle}
                    />
                  </Field>

                  <Field label="عدد المرات في اليوم">
                    <select
                      value={med.frequency}
                      onChange={e => updateMed(med.id, 'frequency', Number(e.target.value))}
                      style={inputStyle}
                    >
                      {FREQ_OPTIONS.map(o => (
                        <option key={o.value} value={o.value}>{o.label}</option>
                      ))}
                    </select>
                  </Field>

                  <Field label="المدة">
                    <select
                      value={med.duration}
                      onChange={e => updateMed(med.id, 'duration', e.target.value)}
                      style={inputStyle}
                    >
                      {DURATION_OPTIONS.map(d => (
                        <option key={d} value={d}>{d}</option>
                      ))}
                    </select>
                  </Field>
                </div>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={addMed}
            style={{
              marginTop: '0.75rem', display: 'flex', alignItems: 'center', gap: 6,
              padding: '0.55rem 0.9rem', borderRadius: 10, border: '1.5px dashed #0066cc',
              background: 'none', color: '#0066cc', cursor: 'pointer',
              fontSize: '0.85rem', fontWeight: 600,
            }}
          >
            <Plus size={15} /> إضافة دواء
          </button>
        </Card>

        {/* Errors / success */}
        {error && (
          <div style={{
            padding: '0.65rem 1rem', borderRadius: 10,
            background: '#fff0f0', border: '1px solid #ffcccc',
            color: '#c0392b', fontSize: '0.85rem', marginBottom: '0.75rem',
            display: 'flex', alignItems: 'center', gap: 7,
          }}>
            <AlertTriangle size={15} /> {error}
          </div>
        )}
        {success && (
          <div style={{
            padding: '0.65rem 1rem', borderRadius: 10,
            background: '#e8f8f2', border: '1px solid #00b386',
            color: '#007a5a', fontSize: '0.85rem', marginBottom: '0.75rem',
            display: 'flex', alignItems: 'center', gap: 7,
          }}>
            <CheckCircle size={15} /> تم حفظ الوصفة بنجاح!
          </div>
        )}

        <button
          type="submit"
          disabled={loading || !selectedPat}
          style={{
            width: '100%', padding: '0.85rem', borderRadius: 12, border: 'none',
            background: (loading || !selectedPat) ? '#ccc' : 'linear-gradient(135deg,#0066cc,#00b386)',
            color: 'white', fontWeight: 700, fontSize: '0.95rem',
            cursor: (loading || !selectedPat) ? 'not-allowed' : 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
          }}
        >
          {loading && <Loader2 size={17} style={{ animation: 'spin 1s linear infinite' }} />}
          {loading ? 'جاري الحفظ...' : 'حفظ الوصفة الطبية'}
        </button>
      </form>

      {/* Previous prescriptions */}
      {selectedPat && (
        <div style={{ marginTop: '2rem' }}>
          <h2 style={{ fontSize: '1rem', fontWeight: 700, color: '#1a1a2e', marginBottom: '0.75rem' }}>
            وصفات سابقة لـ {selectedPat.name}
          </h2>

          {loadingPresc ? (
            <div style={{ display: 'flex', justifyContent: 'center', padding: '1.5rem' }}>
              <Loader2 size={22} style={{ animation: 'spin 1s linear infinite', color: '#0066cc' }} />
            </div>
          ) : !prevPresc.length ? (
            <p style={{ color: '#aaa', fontSize: '0.85rem' }}>لا توجد وصفات سابقة</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
              {prevPresc.map(p => (
                <div key={p.id} style={{
                  background: 'white', borderRadius: 12, padding: '0.9rem 1rem',
                  boxShadow: '0 2px 8px rgba(0,0,0,0.05)',
                  borderRight: '4px solid #00b386',
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                    <span style={{ fontWeight: 700, fontSize: '0.85rem', color: '#1a1a2e' }}>
                      {p.diagnosis || 'وصفة طبية'}
                    </span>
                    <span style={{ fontSize: '0.75rem', color: '#aaa' }}>
                      {(p.created_at || '').slice(0, 10)}
                    </span>
                  </div>
                  {(p.prescription_items || []).map((item, i) => (
                    <div key={i} style={{
                      display: 'flex', alignItems: 'center', gap: 6,
                      fontSize: '0.82rem', color: '#444', marginBottom: 3,
                    }}>
                      <Pill size={12} color="#0066cc" />
                      <span style={{ fontWeight: 600 }}>{item.medication_name}</span>
                      {item.dosage && <span style={{ color: '#888' }}>— {item.dosage}</span>}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <style>{`@keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}`}</style>
    </div>
  )
}

function Card({ title, children }) {
  return (
    <div style={{
      background: 'white', borderRadius: 14, padding: '1.25rem',
      boxShadow: '0 2px 8px rgba(0,0,0,0.05)', marginBottom: '1rem',
    }}>
      <h3 style={{ fontSize: '0.9rem', fontWeight: 700, color: '#1a1a2e', marginBottom: '0.85rem' }}>
        {title}
      </h3>
      {children}
    </div>
  )
}

function Field({ label, required, children }) {
  return (
    <div>
      <label style={{ display: 'block', fontSize: '0.77rem', fontWeight: 600, color: '#555', marginBottom: 4 }}>
        {label}{required && <span style={{ color: '#e63946' }}> *</span>}
      </label>
      {children}
    </div>
  )
}

const inputStyle = {
  width: '100%', padding: '0.55rem 0.75rem', borderRadius: 8,
  border: '1.5px solid #dde', fontSize: '0.87rem', outline: 'none',
  background: 'white',
}
