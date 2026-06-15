import React from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider, useAuth } from './context/AuthContext'
import Login from './pages/Login'
import Layout from './components/Layout'
import Overview from './pages/Overview'
import Appointments from './pages/Appointments'
import Patients from './pages/Patients'
import PatientDetail from './pages/PatientDetail'
import DoctorChat from './pages/DoctorChat'
import Prescriptions from './pages/Prescriptions'

function PrivateRoute({ children }) {
  const { token } = useAuth()
  return token ? children : <Navigate to="/" replace />
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Login />} />
          <Route path="/dashboard" element={<PrivateRoute><Layout /></PrivateRoute>}>
            <Route index element={<Navigate to="overview" replace />} />
            <Route path="overview"       element={<Overview />} />
            <Route path="appointments"   element={<Appointments />} />
            <Route path="patients"       element={<Patients />} />
            <Route path="patients/:id"   element={<PatientDetail />} />
            <Route path="chat"           element={<DoctorChat />} />
            <Route path="prescriptions"  element={<Prescriptions />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  )
}
