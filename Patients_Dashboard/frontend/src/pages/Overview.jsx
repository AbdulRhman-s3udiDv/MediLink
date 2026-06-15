import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import Tilt from 'react-parallax-tilt';
import { supabase } from '../supabaseClient';
import { Activity, Calendar, FileText, TrendingUp, ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

export default function Overview() {
  const { t } = useTranslation();
  const [profile, setProfile] = useState(null);
  const [dashboardData, setDashboardData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function fetchProfile() {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        setProfile(user.user_metadata);
        try {
          const res = await fetch(`${import.meta.env.VITE_API_URL}/api/patient/dashboard-data/${user.id}`);
          const data = await res.json();
          setDashboardData(data);
        } catch (e) { console.error(e); }
      }
      setLoading(false);
    }
    fetchProfile();
  }, []);

  const containerVariants = {
    hidden: { opacity: 0 },
    show: {
      opacity: 1,
      transition: { staggerChildren: 0.1 }
    }
  };

  const itemVariants = {
    hidden: { opacity: 0, y: 20 },
    show: { opacity: 1, y: 0, transition: { type: "spring", stiffness: 300 } }
  };

  if (loading) return <div>{t('overview.Loading dashboard...')}</div>;

  return (
    <motion.div 
      variants={containerVariants}
      initial="hidden"
      animate="show"
      className="overview-container"
    >
      {/* 3D Interactive Welcome Card */}
      <Tilt tiltMaxAngleX={5} tiltMaxAngleY={5} perspective={1000} transitionSpeed={1500} scale={1.02} glareEnable={true} glareMaxOpacity={0.4} glareColor="#ffffff" glarePosition="all" style={{ height: '300px', transformStyle: 'preserve-3d', zIndex: 10 }}>
        <motion.div variants={itemVariants} className="glass-panel" style={{ background: 'linear-gradient(135deg, rgba(0, 102, 204, 0.85), rgba(0, 179, 134, 0.85))', color: 'white', padding: '3rem', borderRadius: '16px', display: 'flex', flexDirection: 'column', justifyContent: 'center', height: '100%', position: 'relative', overflow: 'hidden', boxShadow: '0 20px 40px rgba(0,102,204,0.3)' }}>
          <div style={{ zIndex: 2, transform: 'translateZ(60px)' }}>
            <h1 style={{ fontSize: '2.8rem', marginBottom: '0.8rem', fontWeight: 800 }}>{t('overview.Welcome back')}, {profile?.full_name?.split(' ')[0]}!</h1>
            <p style={{ fontSize: '1.1rem', opacity: 0.9, maxWidth: '600px', lineHeight: 1.6 }}>{t('overview.Welcome text')}</p>
            <Link to="/dashboard/appointments" className="auth-btn" style={{ background: 'white', color: 'var(--primary)', width: 'auto', display: 'inline-block', padding: '0.8rem 2.5rem', marginTop: '2rem', fontWeight: "bold", textDecoration: 'none', borderRadius: '30px' }}>{t('overview.View Schedule')}</Link>
          </div>
          {/* Abstract 3D Shapes & Glyphs */}
          <div style={{ position: 'absolute', right: '-50px', top: '-50px', width: '350px', height: '350px', background: 'rgba(255,255,255,0.08)', borderRadius: '50%', transform: 'translateZ(20px)', filter: 'blur(10px)' }} />
          <div style={{ position: 'absolute', right: '150px', bottom: '-80px', width: '250px', height: '250px', background: 'rgba(255,255,255,0.12)', borderRadius: '50%', transform: 'translateZ(50px)', filter: 'blur(5px)' }} />
          <Activity size={240} style={{ position: 'absolute', right: '20px', top: '30px', color: 'rgba(255,255,255,0.1)', transform: 'translateZ(10px)' }} />
        </motion.div>
      </Tilt>

      <motion.div variants={containerVariants} className="dashboard-grid" style={{ marginTop: '2rem' }}>
        <motion.div variants={itemVariants} className="stat-card glass-panel" style={{ cursor: 'pointer' }}>
          <div className="stat-icon" style={{ background: 'rgba(230, 57, 70, 0.1)', color: '#e63946' }}><Activity size={24} /></div>
          <div className="stat-content">
             <h3>{t('overview.Blood Pressure')}</h3>
             <p>{dashboardData?.vitals?.[0] ? `${dashboardData.vitals[0].blood_pressure_systolic} / ${dashboardData.vitals[0].blood_pressure_diastolic}` : '---'}</p>
          </div>
        </motion.div>
        
        <motion.div variants={itemVariants} className="stat-card glass-panel" style={{ cursor: 'pointer' }}>
          <div className="stat-icon" style={{ background: 'rgba(0, 179, 134, 0.1)', color: 'var(--secondary)' }}><TrendingUp size={24} /></div>
          <div className="stat-content">
             <h3>{t('overview.Last Recorded BMI')}</h3>
             <p>{dashboardData?.vitals?.[0]?.bmi || '---'}</p>
          </div>
        </motion.div>

        <motion.div variants={itemVariants} className="stat-card glass-panel" style={{ cursor: 'pointer' }}>
          <div className="stat-icon" style={{ background: 'rgba(244, 162, 97, 0.1)', color: '#f4a261' }}><FileText size={24} /></div>
          <div className="stat-content">
             <h3>{t('overview.Pending Lab Results')}</h3>
             <p style={{ color: '#f4a261' }}>{dashboardData?.labs?.filter(l => l.status === 'Pending').length || 0} {t('overview.Tests')}</p>
          </div>
        </motion.div>
      </motion.div>

      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '1.5rem', marginTop: '1.5rem' }}>
        <motion.div variants={itemVariants} className="widget glass-panel" style={{ minHeight: '300px' }}>
          <h3 className="widget-title">{t('overview.Appointments Agenda')}</h3>
          {dashboardData?.appointments && dashboardData.appointments.length > 0 ? (
            dashboardData.appointments.slice(0, 3).map((apt, i) => (
              <div key={i} style={{ borderLeft: '4px solid var(--primary)', marginBottom: '1rem', background: 'rgba(0,0,0,0.02)', padding: '1rem 1rem 1rem 1.5rem', borderRadius: '0 8px 8px 0', transition: 'all 0.2s', cursor: 'pointer' }}>
                <h4 style={{ margin: '0 0 0.5rem 0', display: 'flex', justifyContent: 'space-between' }}>
                  {apt.doctors?.profiles?.full_name || t('overview.Doctor')}
                  <span style={{ padding: '0.2rem 0.6rem', fontSize: '0.75rem', background: 'var(--primary)', color: 'white', borderRadius: '12px' }}>{apt.status}</span>
                </h4>
                <p style={{ margin: '0 0 0.5rem 0', color: 'var(--text-muted)', fontSize: '0.9rem' }}>{apt.doctors?.specializations?.name || t('overview.General')}</p>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--primary)', fontSize: '0.9rem', fontWeight: 500 }}>
                  <Calendar size={16} /> {new Date(apt.scheduled_at).toLocaleString()}
                </div>
              </div>
            ))
          ) : (
             <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>{t('overview.No appointments scheduled')}</div>
          )}
          <Link to="/dashboard/appointments" style={{ display: 'inline-flex', alignItems: 'center', color: 'var(--primary)', textDecoration: 'none', fontWeight: 600, alignSelf: 'flex-start', marginTop: 'auto', padding: '0.5rem 0', transition: 'gap 0.2s' }}>
            {t('overview.Launch Scheduler')} <ChevronRight size={18} />
          </Link>
        </motion.div>

        <motion.div variants={itemVariants} className="widget glass-panel" style={{ background: 'linear-gradient(135deg, var(--primary), var(--secondary))', color: 'white', minHeight: '300px' }}>
          <h3 className="widget-title" style={{ color: 'white' }}>{t('overview.Quick Actions')}</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <Link to="/dashboard/doctors" style={{ background: 'rgba(255,255,255,0.15)', padding: '1rem', borderRadius: '12px', color: 'white', textDecoration: 'none', display: 'flex', justifyContent: 'space-between', alignItems: 'center', backdropFilter: 'blur(10px)', transition: 'background 0.2s' }}>{t('overview.Book new visit')} <ChevronRight size={20}/></Link>
            <Link to="/dashboard/prescriptions" style={{ background: 'rgba(255,255,255,0.15)', padding: '1rem', borderRadius: '12px', color: 'white', textDecoration: 'none', display: 'flex', justifyContent: 'space-between', alignItems: 'center', backdropFilter: 'blur(10px)', transition: 'background 0.2s' }}>{t('overview.Refill medicines')} <ChevronRight size={20}/></Link>
            <Link to="/dashboard/vitals" style={{ background: 'rgba(255,255,255,0.15)', padding: '1rem', borderRadius: '12px', color: 'white', textDecoration: 'none', display: 'flex', justifyContent: 'space-between', alignItems: 'center', backdropFilter: 'blur(10px)', transition: 'background 0.2s' }}>{t('overview.Log manual vitals')} <ChevronRight size={20}/></Link>
          </div>
        </motion.div>
      </div>

    </motion.div>
  );
}
