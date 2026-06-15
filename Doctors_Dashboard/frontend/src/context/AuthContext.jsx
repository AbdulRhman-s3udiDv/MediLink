import React, { createContext, useContext, useState, useEffect } from 'react'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [token,  setToken]  = useState(() => localStorage.getItem('doctor_token') || '')
  const [doctor, setDoctor] = useState(() => {
    try { return JSON.parse(localStorage.getItem('doctor_info') || 'null') } catch { return null }
  })

  const login = (tok, info) => {
    setToken(tok)
    setDoctor(info)
    localStorage.setItem('doctor_token', tok)
    localStorage.setItem('doctor_info', JSON.stringify(info))
  }

  const logout = () => {
    setToken('')
    setDoctor(null)
    localStorage.removeItem('doctor_token')
    localStorage.removeItem('doctor_info')
  }

  return (
    <AuthContext.Provider value={{ token, doctor, login, logout }}>
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => useContext(AuthContext)
