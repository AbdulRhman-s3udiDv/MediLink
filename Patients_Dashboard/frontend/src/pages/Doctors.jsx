import React, { useEffect, useState, useMemo, useCallback } from 'react';
import { supabase } from '../supabaseClient';
import { motion, AnimatePresence } from 'framer-motion';
import { Star, Award, Calendar, Clock, X, CheckCircle, Search, MapPin, Filter, ChevronLeft, ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';

// ─── tiny calendar helper ────────────────────────────────────────────────────
const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const DAYS   = ['Su','Mo','Tu','We','Th','Fr','Sa'];

function MiniCalendar({ doctorId, selectedDate, onSelect }) {
  const today = new Date(); today.setHours(0,0,0,0);
  const maxDate = new Date(today); maxDate.setMonth(maxDate.getMonth() + 2);

  const [viewYear,  setViewYear]  = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());

  const firstDay = new Date(viewYear, viewMonth, 1).getDay();
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();

  const prevMonth = () => {
    if (viewMonth === 0) { setViewMonth(11); setViewYear(y => y - 1); }
    else setViewMonth(m => m - 1);
  };
  const nextMonth = () => {
    if (viewMonth === 11) { setViewMonth(0); setViewYear(y => y + 1); }
    else setViewMonth(m => m + 1);
  };

  const cells = [];
  for (let i = 0; i < firstDay; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);

  return (
    <div style={{ width: '100%' }}>
      {/* Month nav */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem' }}>
        <button onClick={prevMonth} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '0.3rem', borderRadius: '6px', color: 'var(--text-muted)' }}><ChevronLeft size={18}/></button>
        <span style={{ fontWeight: 700, fontSize: '0.95rem' }}>{MONTHS[viewMonth]} {viewYear}</span>
        <button onClick={nextMonth} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '0.3rem', borderRadius: '6px', color: 'var(--text-muted)' }}><ChevronRight size={18}/></button>
      </div>
      {/* Day headers */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '2px', marginBottom: '4px' }}>
        {DAYS.map(d => <div key={d} style={{ textAlign: 'center', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', padding: '4px 0' }}>{d}</div>)}
      </div>
      {/* Date cells */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '2px' }}>
        {cells.map((day, i) => {
          if (!day) return <div key={`e-${i}`} />;
          const cellDate = new Date(viewYear, viewMonth, day);
          const iso = cellDate.toISOString().split('T')[0];
          const isSunday  = cellDate.getDay() === 0;
          const isPast    = cellDate < today;
          const isFuture  = cellDate > maxDate;
          const isDisabled = isSunday || isPast || isFuture;
          const isSelected = selectedDate === iso;
          const isToday    = cellDate.getTime() === today.getTime();

          return (
            <button
              key={day}
              onClick={() => !isDisabled && onSelect(iso)}
              style={{
                padding: '6px 2px',
                borderRadius: '8px',
                border: isSelected ? '2px solid var(--primary)' : '2px solid transparent',
                background: isSelected ? 'var(--primary)' : isToday ? 'rgba(0,102,204,0.08)' : 'transparent',
                color: isSelected ? 'white' : isDisabled ? 'var(--glass-border)' : 'var(--text-main)',
                fontWeight: isSelected || isToday ? 700 : 400,
                fontSize: '0.85rem',
                cursor: isDisabled ? 'default' : 'pointer',
                textAlign: 'center',
                transition: 'all 0.15s',
              }}
            >
              {day}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ─── main component ───────────────────────────────────────────────────────────
export default function Doctors() {
  const { t } = useTranslation();
  const [doctors, setDoctors] = useState([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [searchQuery,   setSearchQuery]   = useState('');
  const [selectedSpec,  setSelectedSpec]  = useState('All');
  const [availableOnly, setAvailableOnly] = useState(false);
  const [minRating,     setMinRating]     = useState(0);
  const [sortBy,        setSortBy]        = useState('rating');

  // Booking modal
  const [bookingDoctor,  setBookingDoctor]  = useState(null);
  const [bookingDate,    setBookingDate]    = useState('');
  const [availableSlots, setAvailableSlots] = useState([]);
  const [slotsLoading,   setSlotsLoading]   = useState(false);
  const [selectedSlot,   setSelectedSlot]   = useState('');
  const [bookingReason,  setBookingReason]  = useState('');
  const [bookingLoading, setBookingLoading] = useState(false);
  const [bookingSuccess, setBookingSuccess] = useState(false);
  const [bookingError,   setBookingError]   = useState('');
  const [noSlotsMsg,     setNoSlotsMsg]     = useState('');

  // Load doctors
  useEffect(() => {
    fetch(`${import.meta.env.VITE_API_URL}/api/patient/doctors`)
      .then(r => r.json())
      .then(d => setDoctors(d.doctors || []))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  // Fetch available slots whenever doctor+date changes
  useEffect(() => {
    if (!bookingDoctor || !bookingDate) { setAvailableSlots([]); setNoSlotsMsg(''); return; }
    setSlotsLoading(true);
    setSelectedSlot('');
    setAvailableSlots([]);
    setNoSlotsMsg('');
    fetch(`${import.meta.env.VITE_API_URL}/api/appointments/available-slots/${bookingDoctor.id}/${bookingDate}`)
      .then(r => r.json())
      .then(d => {
        setAvailableSlots(d.slots || []);
        if ((d.slots || []).length === 0) setNoSlotsMsg(d.message || 'No available slots on this day.');
      })
      .catch(() => setNoSlotsMsg('Could not load slots. Please try again.'))
      .finally(() => setSlotsLoading(false));
  }, [bookingDoctor, bookingDate]);

  // Derived specializations
  const specializations = useMemo(() => {
    const names = doctors.map(d => d.specializations?.name || t('doctors.General Practice'));
    return ['All', ...Array.from(new Set(names)).sort()];
  }, [doctors]);

  // Filtered + sorted
  const filteredDoctors = useMemo(() => {
    let result = [...doctors];
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      result = result.filter(d =>
        d.profiles?.full_name?.toLowerCase().includes(q) ||
        d.specializations?.name?.toLowerCase().includes(q) ||
        d.bio?.toLowerCase().includes(q) ||
        d.clinic_address?.toLowerCase().includes(q)
      );
    }
    if (selectedSpec !== 'All') result = result.filter(d => d.specializations?.name === selectedSpec);
    if (availableOnly)          result = result.filter(d => d.is_available);
    if (minRating > 0)          result = result.filter(d => parseFloat(d.rating || 0) >= minRating);
    switch (sortBy) {
      case 'rating':     result.sort((a, b) => (b.rating || 0) - (a.rating || 0)); break;
      case 'experience': result.sort((a, b) => (b.years_of_experience || 0) - (a.years_of_experience || 0)); break;
      case 'fee_asc':    result.sort((a, b) => (a.consultation_fee || 0) - (b.consultation_fee || 0)); break;
      case 'fee_desc':   result.sort((a, b) => (b.consultation_fee || 0) - (a.consultation_fee || 0)); break;
    }
    return result;
  }, [doctors, searchQuery, selectedSpec, availableOnly, minRating, sortBy]);

  const openBooking = (doc) => {
    setBookingDoctor(doc);
    setBookingDate('');
    setAvailableSlots([]);
    setSelectedSlot('');
    setBookingReason('');
    setBookingSuccess(false);
    setBookingError('');
    setNoSlotsMsg('');
  };
  const closeModal = () => setBookingDoctor(null);

  const handleBook = async () => {
    if (!bookingDate || !selectedSlot) { setBookingError('Please select a date and a time slot.'); return; }
    setBookingLoading(true);
    setBookingError('');
    try {
      const { data: { user } }    = await supabase.auth.getUser();
      const { data: { session } } = await supabase.auth.getSession();
      if (!user) throw new Error('You must be signed in.');

      const scheduledAt  = `${bookingDate}T${selectedSlot}:00`;
      const accessToken  = session?.access_token || '';

      const res = await fetch(`${import.meta.env.VITE_API_URL}/api/appointments/book`, {
        method: 'POST',
        headers: {
          'Content-Type':  'application/json',
          ...(accessToken ? { 'Authorization': `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify({
          auth_user_id: user.id,
          doctor_id:    bookingDoctor.id,
          scheduled_at: scheduledAt,
          reason:       bookingReason || 'General Consultation',
          full_name:    user.user_metadata?.full_name || user.email?.split('@')[0] || 'Patient',
          email:        user.email || '',
          phone:        user.user_metadata?.phone || '',
        }),
      });
      if (!res.ok) { const err = await res.json(); throw new Error(err.detail || 'Booking failed'); }
      setBookingSuccess(true);
    } catch (e) { setBookingError(e.message); }
    setBookingLoading(false);
  };

  // ── format "09:00" → "9:00 AM"
  const fmt12 = (t) => {
    const [h, m] = t.split(':').map(Number);
    const ampm = h >= 12 ? 'PM' : 'AM';
    const h12  = h % 12 || 12;
    return `${h12}:${String(m).padStart(2,'0')} ${ampm}`;
  };

  if (loading) return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '300px', color: 'var(--text-muted)' }}>
      {t('doctors.Loading care team...')}
    </div>
  );

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>

      {/* ──────────── Booking Modal ──────────── */}
      <AnimatePresence>
        {bookingDoctor && (
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(10px)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem', overflowY: 'auto' }}
            onClick={closeModal}
          >
            <motion.div
              initial={{ scale: 0.92, opacity: 0, y: 24 }} animate={{ scale: 1, opacity: 1, y: 0 }} exit={{ scale: 0.92, opacity: 0 }}
              transition={{ type: 'spring', stiffness: 280, damping: 26 }}
              style={{ background: 'var(--bg-card, #fff)', borderRadius: '24px', padding: '2rem', width: '100%', maxWidth: '700px', boxShadow: '0 32px 80px rgba(0,0,0,0.35)', margin: 'auto' }}
              onClick={e => e.stopPropagation()}
            >
              {bookingSuccess ? (
                /* ── Success ── */
                <div style={{ textAlign: 'center', padding: '2rem 0' }}>
                  <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 200 }}>
                    <CheckCircle size={80} color="var(--secondary)" style={{ marginBottom: '1.5rem' }} />
                  </motion.div>
                  <h2 style={{ margin: '0 0 0.75rem' }}>{t('doctors.Appointment Confirmed!')}</h2>
                  <p style={{ color: 'var(--text-muted)', marginBottom: '0.5rem' }}>
                    <strong>{bookingDoctor.profiles?.full_name}</strong> · {bookingDoctor.specializations?.name}
                  </p>
                  <p style={{ color: 'var(--primary)', fontWeight: 700, fontSize: '1.15rem', marginBottom: '2rem' }}>
                    📅 {new Date(bookingDate).toLocaleDateString('default', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })} &nbsp;·&nbsp; 🕐 {fmt12(selectedSlot)}
                  </p>
                  <button onClick={closeModal} style={{ background: 'linear-gradient(135deg, var(--primary), var(--secondary))', color: 'white', border: 'none', borderRadius: '12px', padding: '0.9rem 2.5rem', fontWeight: 700, fontSize: '1rem', cursor: 'pointer' }}>{t('doctors.Done')}</button>
                </div>
              ) : (
                <>
                  {/* Header */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1.5rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                      <div style={{ width: '50px', height: '50px', borderRadius: '50%', background: 'linear-gradient(135deg, var(--primary), var(--secondary))', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: '1.2rem', flexShrink: 0 }}>
                        {bookingDoctor.profiles?.full_name?.split(' ').map(w=>w[0]).slice(0,2).join('') || 'D'}
                      </div>
                      <div>
                        <h2 style={{ margin: '0 0 0.2rem', fontSize: '1.3rem' }}>{bookingDoctor.profiles?.full_name}</h2>
                        <span style={{ color: 'var(--primary)', fontWeight: 600, fontSize: '0.9rem' }}>{bookingDoctor.specializations?.name} · ${bookingDoctor.consultation_fee || 0} {t('doctors.fee')}</span>
                      </div>
                    </div>
                    <button onClick={closeModal} style={{ background: 'rgba(0,0,0,0.07)', border: 'none', borderRadius: '50%', width: '36px', height: '36px', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0 }}>
                      <X size={17} />
                    </button>
                  </div>

                  {/* Two-column layout: calendar | slots */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.5rem', marginBottom: '1.25rem' }}>
                    {/* Calendar */}
                    <div>
                      <p style={{ margin: '0 0 0.75rem', fontWeight: 700, fontSize: '0.9rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                        <Calendar size={13} style={{ verticalAlign: 'middle', marginRight: '0.3rem' }} />{t('doctors.Select Date')}
                      </p>
                      <MiniCalendar doctorId={bookingDoctor.id} selectedDate={bookingDate} onSelect={setBookingDate} />
                    </div>

                    {/* Slots */}
                    <div>
                      <p style={{ margin: '0 0 0.75rem', fontWeight: 700, fontSize: '0.9rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                        <Clock size={13} style={{ verticalAlign: 'middle', marginRight: '0.3rem' }} />{t('doctors.Available Times')}
                      </p>

                      {!bookingDate && (
                        <div style={{ color: 'var(--text-muted)', fontSize: '0.88rem', padding: '2rem 0', textAlign: 'center' }}>
                          {t('doctors.Pick a date first')}
                        </div>
                      )}

                      {slotsLoading && (
                        <div style={{ color: 'var(--text-muted)', fontSize: '0.88rem', padding: '2rem 0', textAlign: 'center' }}>
                          {t('doctors.Loading slots...')}
                        </div>
                      )}

                      {!slotsLoading && bookingDate && availableSlots.length === 0 && (
                        <div style={{ color: '#e63946', fontSize: '0.88rem', padding: '1.5rem 0', textAlign: 'center' }}>
                          {noSlotsMsg || 'No slots available.'}
                        </div>
                      )}

                      {!slotsLoading && availableSlots.length > 0 && (
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '6px', maxHeight: '240px', overflowY: 'auto', paddingRight: '2px' }}>
                          {availableSlots.map(slot => (
                            <button
                              key={slot}
                              onClick={() => setSelectedSlot(slot)}
                              style={{
                                padding: '0.55rem 0.5rem',
                                borderRadius: '10px',
                                border: `2px solid ${selectedSlot === slot ? 'var(--primary)' : 'var(--glass-border)'}`,
                                background: selectedSlot === slot ? 'var(--primary)' : 'transparent',
                                color: selectedSlot === slot ? 'white' : 'var(--text-main)',
                                fontWeight: selectedSlot === slot ? 700 : 500,
                                fontSize: '0.85rem',
                                cursor: 'pointer',
                                transition: 'all 0.15s',
                                textAlign: 'center',
                              }}
                            >
                              {fmt12(slot)}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Selected slot summary */}
                  {bookingDate && selectedSlot && (
                    <div style={{ background: 'linear-gradient(135deg, rgba(0,102,204,0.06), rgba(0,179,134,0.06))', border: '1px solid rgba(0,102,204,0.15)', borderRadius: '12px', padding: '0.9rem 1.25rem', marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.75rem', fontSize: '0.9rem' }}>
                      <Calendar size={16} color="var(--primary)" />
                      <span><strong>{new Date(bookingDate).toLocaleDateString('default', { weekday: 'short', month: 'short', day: 'numeric' })}</strong> at <strong>{fmt12(selectedSlot)}</strong></span>
                    </div>
                  )}

                  {/* Reason */}
                  <div style={{ marginBottom: '1.25rem' }}>
                    <label style={{ display: 'block', marginBottom: '0.4rem', fontWeight: 600, fontSize: '0.87rem', color: 'var(--text-muted)' }}>{t('doctors.Reason for Visit')} <span style={{ fontWeight: 400 }}>{t('doctors.optional')}</span></label>
                    <textarea
                      rows={2}
                      placeholder={t('doctors.Describe your symptoms')}
                      value={bookingReason}
                      onChange={e => setBookingReason(e.target.value)}
                      style={{ width: '100%', padding: '0.7rem', borderRadius: '10px', border: '1.5px solid var(--glass-border)', background: 'transparent', color: 'var(--text-main)', fontSize: '0.9rem', resize: 'none', boxSizing: 'border-box', fontFamily: 'inherit' }}
                    />
                  </div>

                  {bookingError && (
                    <div style={{ color: '#e63946', background: 'rgba(230,57,70,0.08)', padding: '0.7rem 1rem', borderRadius: '10px', marginBottom: '1rem', fontSize: '0.88rem' }}>
                      {bookingError}
                    </div>
                  )}

                  <button
                    onClick={handleBook}
                    disabled={bookingLoading || !selectedSlot}
                    style={{ width: '100%', padding: '0.95rem', borderRadius: '12px', border: 'none', background: (!selectedSlot || bookingLoading) ? 'rgba(0,0,0,0.08)' : 'linear-gradient(135deg, var(--primary), var(--secondary))', color: (!selectedSlot || bookingLoading) ? '#aaa' : 'white', fontWeight: 700, fontSize: '1rem', cursor: (!selectedSlot || bookingLoading) ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', transition: 'all 0.2s', boxShadow: selectedSlot ? '0 6px 20px rgba(0,102,204,0.25)' : 'none' }}
                  >
                    <Calendar size={18} /> {bookingLoading ? t('doctors.Booking...') : selectedSlot ? `${t('doctors.Confirm')} — ${fmt12(selectedSlot)}` : t('doctors.Select a time slot')}
                  </button>
                </>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ──────────── Filters ──────────── */}
      <div className="glass-panel" style={{ padding: '1.25rem 1.5rem', marginBottom: '1.5rem' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center' }}>
          <div style={{ position: 'relative', flex: '1 1 200px', minWidth: '160px' }}>
            <Search size={15} style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', pointerEvents: 'none' }} />
            <input type="text" placeholder={t('doctors.Search doctors')} value={searchQuery} onChange={e => setSearchQuery(e.target.value)}
              style={{ width: '100%', padding: '0.6rem 0.75rem 0.6rem 2.1rem', borderRadius: '10px', border: '1.5px solid var(--glass-border)', background: 'transparent', color: 'var(--text-main)', fontSize: '0.88rem', boxSizing: 'border-box' }} />
          </div>
          <select value={selectedSpec} onChange={e => setSelectedSpec(e.target.value)}
            style={{ padding: '0.6rem 1rem', borderRadius: '10px', border: '1.5px solid var(--glass-border)', background: 'transparent', color: 'var(--text-main)', fontSize: '0.88rem', cursor: 'pointer', flex: '1 1 150px' }}>
            {specializations.map(s => <option key={s} value={s} style={{ background: 'white' }}>{s}</option>)}
          </select>
          <select value={sortBy} onChange={e => setSortBy(e.target.value)}
            style={{ padding: '0.6rem 1rem', borderRadius: '10px', border: '1.5px solid var(--glass-border)', background: 'transparent', color: 'var(--text-main)', fontSize: '0.88rem', cursor: 'pointer', flex: '1 1 150px' }}>
            <option value="rating"     style={{ background: 'white' }}>{t('doctors.Top Rated')}</option>
            <option value="experience" style={{ background: 'white' }}>{t('doctors.Most Experienced')}</option>
            <option value="fee_asc"    style={{ background: 'white' }}>{t('doctors.Lowest Fee')}</option>
            <option value="fee_desc"   style={{ background: 'white' }}>{t('doctors.Highest Fee')}</option>
          </select>
          <select value={minRating} onChange={e => setMinRating(Number(e.target.value))}
            style={{ padding: '0.6rem 1rem', borderRadius: '10px', border: '1.5px solid var(--glass-border)', background: 'transparent', color: 'var(--text-main)', fontSize: '0.88rem', cursor: 'pointer', flex: '1 1 120px' }}>
            <option value={0}   style={{ background: 'white' }}>{t('doctors.Any Rating')}</option>
            <option value={3}   style={{ background: 'white' }}>{t('doctors.3+ Stars')}</option>
            <option value={4}   style={{ background: 'white' }}>{t('doctors.4+ Stars')}</option>
            <option value={4.5} style={{ background: 'white' }}>{t('doctors.4.5+ Stars')}</option>
          </select>
          <button onClick={() => setAvailableOnly(v => !v)}
            style={{ padding: '0.6rem 1.1rem', borderRadius: '10px', border: `1.5px solid ${availableOnly ? 'var(--secondary)' : 'var(--glass-border)'}`, background: availableOnly ? 'rgba(0,179,134,0.12)' : 'transparent', color: availableOnly ? 'var(--secondary)' : 'var(--text-muted)', fontSize: '0.88rem', cursor: 'pointer', fontWeight: availableOnly ? 700 : 400, whiteSpace: 'nowrap', transition: 'all 0.2s' }}>
            {availableOnly ? t('doctors.Available Only') : t('doctors.All Doctors')}
          </button>
          <span style={{ marginLeft: 'auto', color: 'var(--text-muted)', fontSize: '0.85rem', whiteSpace: 'nowrap' }}>
            <Filter size={13} style={{ verticalAlign: 'middle', marginRight: '0.3rem' }} />
            {filteredDoctors.length} {filteredDoctors.length !== 1 ? t('doctors.doctors') : t('doctors.doctor')}
          </span>
        </div>
      </div>

      {filteredDoctors.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '5rem 2rem', color: 'var(--text-muted)' }}>
          <div style={{ fontSize: '3rem', marginBottom: '1rem' }}>🔍</div>
          <p style={{ margin: 0, fontSize: '1.1rem' }}>{t('doctors.No doctors match')}</p>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))', gap: '1.5rem', paddingBottom: '2rem' }}>
          {filteredDoctors.map((doc, i) => {
            const initials = doc.profiles?.full_name?.split(' ').map(w => w[0]).slice(0, 2).join('') || 'D';
            return (
              <motion.div key={doc.id || i} initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: i * 0.04 }}
                className="glass-panel"
                style={{ padding: '2rem', display: 'flex', flexDirection: 'column', gap: '1rem', position: 'relative', overflow: 'hidden', transition: 'box-shadow 0.2s' }}
                onMouseEnter={e => e.currentTarget.style.boxShadow = '0 12px 40px rgba(0,102,204,0.15)'}
                onMouseLeave={e => e.currentTarget.style.boxShadow = ''}
              >
                <div style={{ position: 'absolute', top: '1.2rem', right: '1.2rem', padding: '0.28rem 0.7rem', borderRadius: '20px', fontSize: '0.73rem', fontWeight: 700, background: doc.is_available ? 'rgba(0,179,134,0.12)' : 'rgba(150,150,150,0.12)', color: doc.is_available ? 'var(--secondary)' : '#aaa' }}>
                  ● {doc.is_available ? t('doctors.Available') : t('doctors.Unavailable')}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '1.25rem' }}>
                  <div style={{ width: '66px', height: '66px', borderRadius: '50%', background: 'linear-gradient(135deg, var(--primary), var(--secondary))', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.4rem', fontWeight: 800, flexShrink: 0 }}>
                    {initials}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <h3 style={{ margin: '0 0 0.2rem', fontSize: '1.1rem', fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', paddingRight: '5rem' }}>{doc.profiles?.full_name || t('doctors.Doctor')}</h3>
                    <span style={{ color: 'var(--primary)', fontWeight: 600, fontSize: '0.88rem' }}>{doc.specializations?.name || t('doctors.General Practice')}</span>
                    {doc.qualification && <p style={{ margin: '0.2rem 0 0', fontSize: '0.8rem', color: 'var(--text-muted)' }}>{doc.qualification}</p>}
                  </div>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0.9rem 0', borderTop: '1px solid var(--glass-border)', borderBottom: '1px solid var(--glass-border)' }}>
                  {[
                    { label: t('doctors.Experience'), value: `${doc.years_of_experience || 0} ${t('doctors.yrs')}`, Icon: Award,  iconColor: 'var(--primary)' },
                    { label: t('doctors.Rating'),     value: doc.rating ? Number(doc.rating).toFixed(1) : t('doctors.N/A'), Icon: Star, iconColor: '#f4a261', fill: '#f4a261' },
                    { label: t('doctors.Fee'),        value: `$${doc.consultation_fee || 0}`, Icon: null },
                  ].map((stat, idx, arr) => (
                    <React.Fragment key={stat.label}>
                      <div style={{ textAlign: 'center', flex: 1 }}>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: '0.3rem' }}>{stat.label}</div>
                        <div style={{ fontWeight: 700, fontSize: '0.95rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.3rem' }}>
                          {stat.Icon && <stat.Icon size={14} color={stat.iconColor} fill={stat.fill} />}
                          {stat.value}
                        </div>
                      </div>
                      {idx < arr.length - 1 && <div style={{ width: '1px', background: 'var(--glass-border)', margin: '0 0.5rem' }} />}
                    </React.Fragment>
                  ))}
                </div>
                {doc.clinic_address && (
                  <p style={{ margin: 0, fontSize: '0.83rem', color: 'var(--text-muted)', display: 'flex', gap: '0.4rem', alignItems: 'flex-start' }}>
                    <MapPin size={14} style={{ flexShrink: 0, marginTop: '1px' }} />{doc.clinic_address}
                  </p>
                )}
                {doc.bio && (
                  <p style={{ margin: 0, fontSize: '0.83rem', color: 'var(--text-muted)', lineHeight: 1.5, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                    {doc.bio}
                  </p>
                )}
                <button
                  onClick={() => doc.is_available && openBooking(doc)}
                  disabled={!doc.is_available}
                  style={{ marginTop: '0.25rem', width: '100%', padding: '0.85rem', borderRadius: '12px', border: 'none', background: doc.is_available ? 'linear-gradient(135deg, var(--primary), var(--secondary))' : 'rgba(0,0,0,0.08)', color: doc.is_available ? 'white' : '#aaa', fontWeight: 700, fontSize: '0.95rem', cursor: doc.is_available ? 'pointer' : 'not-allowed', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', boxShadow: doc.is_available ? '0 6px 20px rgba(0,102,204,0.25)' : 'none', transition: 'all 0.2s' }}
                  onMouseEnter={e => { if (doc.is_available) { e.currentTarget.style.transform='translateY(-1px)'; e.currentTarget.style.boxShadow='0 8px 25px rgba(0,102,204,0.35)'; }}}
                  onMouseLeave={e => { e.currentTarget.style.transform=''; e.currentTarget.style.boxShadow=doc.is_available?'0 6px 20px rgba(0,102,204,0.25)':'none'; }}
                >
                  <Calendar size={17} />
                  {doc.is_available ? t('doctors.Book Appointment') : t('doctors.Currently Unavailable')}
                </button>
              </motion.div>
            );
          })}
        </div>
      )}
    </motion.div>
  );
}
