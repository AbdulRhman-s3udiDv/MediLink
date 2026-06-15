import React, { useState } from 'react'
import { Outlet, NavLink, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import {
  LayoutDashboard, Calendar, Users, MessageSquare,
  LogOut, Stethoscope, Menu, X, Pill,
} from 'lucide-react'

const SPEC_AR = {
  Cardiology: 'القلب والأوعية الدموية', Neurology: 'المخ والأعصاب',
  Orthopedics: 'جراحة العظام', Dermatology: 'الجلدية', Pediatrics: 'طب الأطفال',
  Gynecology: 'النساء والتوليد', ENT: 'الأنف والأذن والحنجرة',
  Ophthalmology: 'طب العيون', Psychiatry: 'الطب النفسي',
  Gastroenterology: 'الجهاز الهضمي', Urology: 'المسالك البولية',
  Endocrinology: 'الغدد الصماء والسكر', Pulmonology: 'الصدر والجهاز التنفسي',
  'Internal Medicine': 'الباطنة والأمراض العامة', 'General Surgery': 'الجراحة العامة',
}

const navItems = [
  { to: '/dashboard/overview',     icon: LayoutDashboard, label: 'الرئيسية' },
  { to: '/dashboard/appointments', icon: Calendar,         label: 'المواعيد' },
  { to: '/dashboard/patients',     icon: Users,            label: 'المرضى' },
  { to: '/dashboard/chat',          icon: MessageSquare,    label: 'المساعد الذكي' },
  { to: '/dashboard/prescriptions', icon: Pill,             label: 'الوصفات الطبية' },
]

export default function Layout() {
  const { doctor, logout } = useAuth()
  const navigate = useNavigate()
  const [sidebarOpen, setSidebarOpen] = useState(false)

  const handleLogout = () => { logout(); navigate('/') }

  const Sidebar = ({ mobile = false }) => (
    <aside style={{
      width: 240, background: '#0f172a', color: 'white',
      display: 'flex', flexDirection: 'column',
      height: mobile ? '100%' : '100vh',
      position: mobile ? 'relative' : 'sticky', top: 0,
      flexShrink: 0,
    }}>
      {/* Logo */}
      <div style={{ padding: '1.5rem 1.2rem', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{
            width: 40, height: 40, borderRadius: 10,
            background: 'linear-gradient(135deg,#0066cc,#00b386)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
          }}>
            <Stethoscope size={20} color="white" />
          </div>
          <div>
            <div style={{ fontWeight: 800, fontSize: '0.95rem' }}>MediLink</div>
            <div style={{ fontSize: '0.68rem', color: 'rgba(255,255,255,0.45)' }}>Doctor Portal</div>
          </div>
        </div>

        {/* Doctor info */}
        {doctor && (
          <div style={{
            marginTop: '1rem', padding: '0.75rem', borderRadius: 10,
            background: 'rgba(255,255,255,0.06)',
          }}>
            <div style={{ fontWeight: 700, fontSize: '0.85rem' }}>د. {doctor.name}</div>
            <div style={{ fontSize: '0.72rem', color: 'rgba(255,255,255,0.5)', marginTop: 2 }}>
              {SPEC_AR[doctor.specialization] || doctor.specialization}
            </div>
          </div>
        )}
      </div>

      {/* Nav */}
      <nav style={{ flex: 1, padding: '1rem 0.75rem', display: 'flex', flexDirection: 'column', gap: 4 }}>
        {navItems.map(({ to, icon: Icon, label }) => (
          <NavLink
            key={to} to={to}
            onClick={() => setSidebarOpen(false)}
            style={({ isActive }) => ({
              display: 'flex', alignItems: 'center', gap: 10,
              padding: '0.65rem 0.9rem', borderRadius: 10, textDecoration: 'none',
              color: isActive ? 'white' : 'rgba(255,255,255,0.55)',
              background: isActive ? 'rgba(0,102,204,0.4)' : 'transparent',
              fontWeight: isActive ? 700 : 400, fontSize: '0.88rem',
              transition: 'all 0.15s',
            })}
          >
            <Icon size={18} />
            {label}
          </NavLink>
        ))}
      </nav>

      {/* Logout */}
      <div style={{ padding: '1rem 0.75rem', borderTop: '1px solid rgba(255,255,255,0.08)' }}>
        <button
          onClick={handleLogout}
          style={{
            width: '100%', display: 'flex', alignItems: 'center', gap: 10,
            padding: '0.65rem 0.9rem', borderRadius: 10, border: 'none',
            background: 'rgba(230,57,70,0.15)', color: '#ff6b6b',
            cursor: 'pointer', fontSize: '0.88rem', fontWeight: 600,
          }}
        >
          <LogOut size={17} />
          تسجيل الخروج
        </button>
      </div>
    </aside>
  )

  return (
    <div style={{ display: 'flex', minHeight: '100vh', direction: 'rtl' }}>
      {/* Desktop sidebar */}
      <div style={{ display: 'none' }} className="desktop-sidebar">
        <Sidebar />
      </div>

      {/* Mobile sidebar overlay */}
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          style={{
            position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)',
            zIndex: 200, display: 'flex',
          }}
        >
          <div onClick={e => e.stopPropagation()} style={{ width: 240, height: '100%' }}>
            <Sidebar mobile />
          </div>
        </div>
      )}

      {/* Always-visible sidebar on large screens */}
      <Sidebar />

      {/* Main content */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        {/* Mobile topbar */}
        <div style={{
          display: 'none', padding: '0.75rem 1rem',
          background: '#0f172a', alignItems: 'center', gap: 12,
        }} id="mobile-topbar">
          <button
            onClick={() => setSidebarOpen(true)}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'white' }}
          >
            <Menu size={22} />
          </button>
          <span style={{ color: 'white', fontWeight: 700 }}>MediLink</span>
        </div>

        <main style={{ flex: 1, padding: '1.5rem', overflowY: 'auto' }}>
          <Outlet />
        </main>
      </div>
    </div>
  )
}
