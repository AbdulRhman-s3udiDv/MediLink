import React, { useEffect, useState } from 'react';
import { supabase } from '../supabaseClient';
import { useNavigate, Outlet, Link, useLocation } from 'react-router-dom';
import { Activity, TestTube, Pill, Users, Calendar, LogOut, Bell, HeartPulse, MessageSquare, Globe } from 'lucide-react';
import { motion } from 'framer-motion';
import { useTranslation } from 'react-i18next';

export default function DashboardLayout() {
  const { t, i18n } = useTranslation();
  const [user, setUser] = useState(null);
  const navigate = useNavigate();
  const location = useLocation();

  const toggleLanguage = () => {
    const newLang = i18n.language === 'ar' ? 'en' : 'ar';
    i18n.changeLanguage(newLang);
  };

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.user) setUser(session.user);
      else navigate('/');
    });

    const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') navigate('/');
      else if (session?.user) setUser(session.user);
    });

    return () => authListener.subscription.unsubscribe();
  }, [navigate]);

  const handleSignOut = async () => await supabase.auth.signOut();

  const menuItems = [
    { name: t('nav.Overview'),      path: '/dashboard/overview',      icon: <HeartPulse size={20} /> },
    { name: t('nav.Vitals Sync'),  path: '/dashboard/vitals',        icon: <Activity size={20} /> },
    { name: t('nav.Prescriptions'),path: '/dashboard/prescriptions',  icon: <Pill size={20} /> },
    { name: t('nav.Lab Results'),  path: '/dashboard/labs',           icon: <TestTube size={20} /> },
    { name: t('nav.Care Team'),    path: '/dashboard/doctors',        icon: <Users size={20} /> },
    { name: t('nav.AI Assistant'), path: '/dashboard/chat',           icon: <MessageSquare size={20} />, isAI: true },
  ];

  if (!user) return <div className="auth-container">Loading Workspace...</div>;

  return (
    <div className="layout-container" style={{ background: "linear-gradient(135deg, #e0f2f1 0%, #e3f2fd 100%)" }}>
      {/* Sidebar Navigation */}
      <motion.nav 
        className="sidebar glass-panel"
        initial={{ x: -200, opacity: 0 }}
        animate={{ x: 0, opacity: 1 }}
        transition={{ duration: 0.5, type: "spring" }}
      >
        <div className="sidebar-brand">
          <HeartPulse className="brand-icon" size={28} />
          <h2 className="auth-title" style={{ marginBottom: 0, fontSize: '1.5rem', background: 'linear-gradient(to right, var(--primary), var(--secondary))', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>MediLink</h2>
        </div>
        
        <div className="sidebar-menu">
          {menuItems.map((item) => (
            <Link 
              to={item.path} 
              key={item.name}
              className={`menu-item ${location.pathname.startsWith(item.path) ? 'active' : ''}`}
              style={item.isAI ? {
                marginTop: '0.5rem',
                background: location.pathname.startsWith(item.path)
                  ? 'linear-gradient(135deg, rgba(0,102,204,0.25), rgba(0,179,134,0.15))'
                  : 'linear-gradient(135deg, rgba(0,102,204,0.08), rgba(0,179,134,0.05))',
                border: '1.5px solid rgba(0,102,204,0.2)',
                borderRadius: 12,
              } : {}}
            >
              {item.icon}
              <span>{item.name}</span>
              {item.isAI && <span style={{ fontSize: '0.58rem', background: 'linear-gradient(135deg,#0066cc,#00b386)', color: 'white', padding: '0.1rem 0.4rem', borderRadius: 8, fontWeight: 700, marginLeft: 'auto' }}>AI</span>}
            </Link>
          ))}
        </div>

        <div className="sidebar-footer">
          <div className="user-info">
            <div className="avatar">{user.user_metadata?.full_name?.charAt(0) || 'P'}</div>
            <div className="name-box">
              <span className="user-name">{user.user_metadata?.full_name || 'Patient'}</span>
              <span className="user-email">{user.email}</span>
            </div>
          </div>
          <button className="logout-btn" onClick={handleSignOut}>
            <LogOut size={18} /> {t('layout.Sign Out')}
          </button>
        </div>
      </motion.nav>

      {/* Main Content Area */}
      <main className="main-content">
        <header className="top-header">
           <motion.h1 
             className="page-title"
             initial={{ opacity: 0, y: -20 }}
             animate={{ opacity: 1, y: 0 }}
             key={location.pathname}
           >
             {menuItems.find(i => location.pathname.startsWith(i.path))?.name || 'Dashboard'}
           </motion.h1>
           <div className="header-actions">
              <button className="notification-btn glass-panel" onClick={toggleLanguage} title="Change Language">
                <Globe size={20} />
                <span style={{ marginLeft: '4px', fontSize: '0.85rem', fontWeight: 'bold' }}>{i18n.language === 'ar' ? 'EN' : 'عربي'}</span>
              </button>
              <button className="notification-btn glass-panel">
                <Bell size={20} />
                <span className="badge"></span>
              </button>
           </div>
        </header>

        <div className="content-scroll">
          <Outlet context={{ user }} />
        </div>
      </main>
    </div>
  );
}
