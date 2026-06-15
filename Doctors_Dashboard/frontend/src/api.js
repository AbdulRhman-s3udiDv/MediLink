const BASE = '/doctor'

function authHeaders(token) {
  return { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }
}

export async function fetchDoctors() {
  const r = await fetch(`${BASE}/auth/doctors`)
  if (!r.ok) throw new Error(await r.text())
  return r.json()
}

export async function login(doctor_id, password) {
  const r = await fetch(`${BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ doctor_id, password }),
  })
  if (!r.ok) { const t = await r.text(); throw new Error(t) }
  return r.json()
}

export async function getAppointments(token, { date = '', status = '' } = {}) {
  const params = new URLSearchParams()
  if (date)   params.set('date', date)
  if (status) params.set('status', status)
  const r = await fetch(`${BASE}/appointments?${params}`, { headers: authHeaders(token) })
  if (!r.ok) throw new Error(await r.text())
  return r.json()
}

export async function getTodayAppointments(token) {
  const r = await fetch(`${BASE}/appointments/today`, { headers: authHeaders(token) })
  if (!r.ok) throw new Error(await r.text())
  return r.json()
}

export async function updateAppointmentStatus(token, id, status) {
  const r = await fetch(`${BASE}/appointments/${id}/status`, {
    method: 'PATCH',
    headers: authHeaders(token),
    body: JSON.stringify({ status }),
  })
  if (!r.ok) throw new Error(await r.text())
  return r.json()
}

export async function getPatients(token) {
  const r = await fetch(`${BASE}/patients`, { headers: authHeaders(token) })
  if (!r.ok) throw new Error(await r.text())
  return r.json()
}

export async function getPatientDetail(token, patientId) {
  const r = await fetch(`${BASE}/patients/${patientId}`, { headers: authHeaders(token) })
  if (!r.ok) throw new Error(await r.text())
  return r.json()
}

export async function getStats(token) {
  const r = await fetch(`${BASE}/stats`, { headers: authHeaders(token) })
  if (!r.ok) throw new Error(await r.text())
  return r.json()
}

export async function createPrescription(token, { patient_id, diagnosis, medications }) {
  const r = await fetch(`${BASE}/prescriptions`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ patient_id, diagnosis, medications }),
  })
  if (!r.ok) { const d = await r.json().catch(() => ({})); throw new Error(d.detail || await r.text()) }
  return r.json()
}

export async function getPatientPrescriptions(token, patientId) {
  const r = await fetch(`${BASE}/prescriptions/patient/${patientId}`, { headers: authHeaders(token) })
  if (!r.ok) throw new Error(await r.text())
  return r.json()
}
