import React, { useEffect, useState } from 'react';
import { supabase } from '../supabaseClient';
import { Calendar, Clock, MapPin, CheckCircle, XCircle, AlertCircle, Hourglass } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

const STATUS_CONFIG = {
  pending:   { label: 'Pending',   color: '#f4a261', bg: 'rgba(244,162,97,0.12)',   Icon: Hourglass },
  scheduled: { label: 'Scheduled', color: '#0066cc', bg: 'rgba(0,102,204,0.10)',    Icon: Calendar  },
  confirmed: { label: 'Confirmed', color: '#00b386', bg: 'rgba(0,179,134,0.12)',    Icon: CheckCircle },
  completed: { label: 'Completed', color: '#6c757d', bg: 'rgba(108,117,125,0.10)',  Icon: CheckCircle },
  cancelled: { label: 'Cancelled', color: '#e63946', bg: 'rgba(230,57,70,0.10)',    Icon: XCircle   },
  no_show:   { label: 'No Show',   color: '#e63946', bg: 'rgba(230,57,70,0.10)',    Icon: AlertCircle },
};

function getStatusCfg(status) {
  const key = (status || 'pending').toLowerCase().replace('-', '_').replace(' ', '_');
  return STATUS_CONFIG[key] || STATUS_CONFIG.pending;
}

function isPastAppointment(apt) {
  const terminal = ['completed', 'cancelled', 'no_show'];
  const status = (apt.status || '').toLowerCase();
  return terminal.includes(status) || new Date(apt.scheduled_at) < new Date();
}

export default function Appointments() {
  const { t } = useTranslation();

  const STATUS_CONFIG_I18N = {
    pending:   { label: t('appointments.Pending'),   color: '#f4a261', bg: 'rgba(244,162,97,0.12)',   Icon: Hourglass },
    scheduled: { label: t('appointments.Scheduled'), color: '#0066cc', bg: 'rgba(0,102,204,0.10)',    Icon: Calendar  },
    confirmed: { label: t('appointments.Confirmed'), color: '#00b386', bg: 'rgba(0,179,134,0.12)',    Icon: CheckCircle },
    completed: { label: t('appointments.Completed'), color: '#6c757d', bg: 'rgba(108,117,125,0.10)',  Icon: CheckCircle },
    cancelled: { label: t('appointments.Cancelled'), color: '#e63946', bg: 'rgba(230,57,70,0.10)',    Icon: XCircle   },
    no_show:   { label: t('appointments.No Show'),   color: '#e63946', bg: 'rgba(230,57,70,0.10)',    Icon: AlertCircle },
  };

  const getStatusCfgI18n = (status) => {
    const key = (status || 'pending').toLowerCase().replace('-', '_').replace(' ', '_');
    return STATUS_CONFIG_I18N[key] || STATUS_CONFIG_I18N.pending;
  };

  const [appointments, setAppointments] = useState([]);
  const [loading, setLoading]   = useState(true);
  const [error, setError]       = useState('');
  const [activeTab, setActiveTab] = useState('upcoming');

  useEffect(() => {
    async function loadData() {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return;
        const res = await fetch(`${import.meta.env.VITE_API_URL}/api/appointments/${user.id}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        setAppointments(data.appointments || []);
      } catch (e) {
        console.error(e);
        setError('Could not load appointments. Please try again later.');
      }
      setLoading(false);
    }
    loadData();
  }, []);

  const upcoming = appointments.filter(a => !isPastAppointment(a));
  const past     = appointments.filter(a =>  isPastAppointment(a));
  const displayList = activeTab === 'upcoming' ? upcoming : past;

  if (loading) return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '300px', color: 'var(--text-muted)', fontSize: '1.1rem' }}>
      {t('appointments.Loading appointments...')}
    </div>
  );

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>

      {/* ── Tab Bar ── */}
      <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1.75rem', background: 'rgba(0,0,0,0.05)', borderRadius: '14px', padding: '0.35rem', width: 'fit-content' }}>
        {[
          { key: 'upcoming', label: t('appointments.Upcoming'), count: upcoming.length },
          { key: 'past',     label: t('appointments.Past'),     count: past.length },
        ].map(tab => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            style={{
              padding: '0.65rem 1.6rem',
              borderRadius: '10px',
              border: 'none',
              background: activeTab === tab.key ? 'var(--primary)' : 'transparent',
              color:  activeTab === tab.key ? 'white' : 'var(--text-muted)',
              fontWeight: activeTab === tab.key ? 700 : 500,
              cursor: 'pointer',
              fontSize: '0.92rem',
              transition: 'all 0.2s',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
            }}
          >
            {tab.label}
            <span style={{
              background: activeTab === tab.key ? 'rgba(255,255,255,0.25)' : 'rgba(0,0,0,0.08)',
              borderRadius: '20px',
              padding: '0.1rem 0.55rem',
              fontSize: '0.78rem',
              fontWeight: 700,
            }}>
              {tab.count}
            </span>
          </button>
        ))}
      </div>

      {error && (
        <div style={{ color: '#e63946', background: 'rgba(230,57,70,0.08)', padding: '1rem 1.25rem', borderRadius: '12px', marginBottom: '1rem', fontSize: '0.9rem' }}>
          {error}
        </div>
      )}

      {/* ── Appointment List ── */}
      <AnimatePresence mode="wait">
        <motion.div
          key={activeTab}
          initial={{ opacity: 0, x: 20 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -20 }}
          transition={{ duration: 0.2 }}
        >
          {displayList.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '5rem 2rem', color: 'var(--text-muted)' }}>
              <Calendar size={52} style={{ opacity: 0.25, marginBottom: '1.25rem' }} />
              <p style={{ margin: '0 0 1rem 0', fontSize: '1.1rem', fontWeight: 600 }}>
                {activeTab === 'upcoming' ? t('appointments.No upcoming appointments') : t('appointments.No past appointments')}
              </p>
              {activeTab === 'upcoming' && (
                <Link
                  to="/dashboard/doctors"
                  style={{ display: 'inline-block', padding: '0.75rem 2rem', background: 'linear-gradient(135deg, var(--primary), var(--secondary))', color: 'white', borderRadius: '12px', textDecoration: 'none', fontWeight: 700, fontSize: '0.95rem' }}
                >
                  {t('appointments.Book an Appointment')}
                </Link>
              )}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              {displayList.map((apt, i) => {
                const cfg    = getStatusCfgI18n(apt.status);
                const StatusIcon = cfg.Icon;
                const doctor = apt.doctor;
                const apptDate = new Date(apt.scheduled_at);
                const isPast = activeTab === 'past';

                return (
                  <motion.div
                    key={apt.id || i}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.05 }}
                    className="glass-panel"
                    style={{
                      display: 'flex',
                      gap: '1.5rem',
                      padding: '1.5rem 1.75rem',
                      borderLeft: `5px solid ${isPast ? 'var(--glass-border)' : 'var(--primary)'}`,
                      opacity: isPast ? 0.8 : 1,
                      alignItems: 'flex-start',
                      transition: 'box-shadow 0.2s',
                    }}
                    onMouseEnter={e => { if (!isPast) e.currentTarget.style.boxShadow = '0 8px 30px rgba(0,102,204,0.12)'; }}
                    onMouseLeave={e => { e.currentTarget.style.boxShadow = ''; }}
                  >
                    {/* Date Block */}
                    <div style={{
                      background: isPast ? 'rgba(0,0,0,0.04)' : 'rgba(0,102,204,0.08)',
                      padding: '1rem 1.1rem',
                      borderRadius: '14px',
                      textAlign: 'center',
                      minWidth: '72px',
                      color: isPast ? '#aaa' : 'var(--primary)',
                      flexShrink: 0,
                    }}>
                      <div style={{ fontSize: '2rem', fontWeight: 800, lineHeight: 1 }}>{apptDate.getDate()}</div>
                      <div style={{ fontSize: '0.78rem', fontWeight: 700, textTransform: 'uppercase', marginTop: '0.2rem', letterSpacing: '0.05em' }}>
                        {apptDate.toLocaleDateString('default', { month: 'short' })}
                      </div>
                      <div style={{ fontSize: '0.75rem', marginTop: '0.1rem', opacity: 0.7 }}>{apptDate.getFullYear()}</div>
                    </div>

                    {/* Main info */}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.6rem' }}>
                        <div>
                          <h3 style={{ margin: '0 0 0.2rem 0', fontSize: '1.1rem', fontWeight: 700 }}>
                            {doctor?.profiles?.full_name || t('appointments.Doctor')}
                          </h3>
                          <span style={{ color: 'var(--primary)', fontSize: '0.88rem', fontWeight: 600 }}>
                            {doctor?.specializations?.name || t('appointments.General Practice')}
                          </span>
                        </div>
                        {/* Status Badge */}
                        <span style={{
                          padding: '0.3rem 0.9rem',
                          borderRadius: '20px',
                          fontSize: '0.8rem',
                          fontWeight: 700,
                          background: cfg.bg,
                          color: cfg.color,
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.35rem',
                          whiteSpace: 'nowrap',
                        }}>
                          <StatusIcon size={13} />
                          {cfg.label}
                        </span>
                      </div>

                      {/* Secondary info row */}
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1.25rem', color: 'var(--text-muted)', fontSize: '0.87rem' }}>
                        <span style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                          <Clock size={14} />
                          {apptDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                        {doctor?.clinic_address && (
                          <span style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                            <MapPin size={14} />
                            {doctor.clinic_address}
                          </span>
                        )}
                        {apt.reason_for_visit && (
                          <span style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                            📋 {apt.reason_for_visit}
                          </span>
                        )}
                        {doctor?.consultation_fee && (
                          <span style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                            💰 ${doctor.consultation_fee}
                          </span>
                        )}
                      </div>

                      {/* Notes (if any) */}
                      {apt.notes && (
                        <div style={{ marginTop: '0.75rem', padding: '0.7rem 1rem', background: 'rgba(0,0,0,0.03)', borderRadius: '10px', fontSize: '0.85rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
                          <strong>{t('appointments.Notes')}</strong> {apt.notes}
                        </div>
                      )}
                    </div>
                  </motion.div>
                );
              })}
            </div>
          )}
        </motion.div>
      </AnimatePresence>

    </motion.div>
  );
}
