import React, { useEffect, useState } from 'react';
import { supabase } from '../supabaseClient';
import { Pill, Clock, Calendar, RefreshCcw } from 'lucide-react';
import { motion } from 'framer-motion';

export default function Prescriptions() {
  const [prescriptions, setPrescriptions] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadData() {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        try {
          const res = await fetch(`${import.meta.env.VITE_API_URL}/api/patient/dashboard-data/${user.id}`);
          const data = await res.json();
          setPrescriptions(data.prescriptions || []);
        } catch (e) {
          console.error(e);
        }
      }
      setLoading(false);
    }
    loadData();
  }, []);

  if (loading) return <div>Loading prescriptions...</div>;

  return (
    <motion.div initial={{opacity:0}} animate={{opacity:1}}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(350px, 1fr))', gap: '1.5rem', paddingBottom: '2rem' }}>
        {prescriptions.map((med, i) => (
          <motion.div 
            key={i} 
            initial={{ y: 20, opacity: 0 }} 
            animate={{ y: 0, opacity: 1 }} 
            transition={{ delay: i * 0.1 }}
            className="glass-panel" 
            style={{ padding: '2.5rem', display: 'flex', flexDirection: 'column', gap: '1rem', borderTop: '4px solid var(--primary)' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
               <div>
                 <h3 style={{ margin: '0 0 0.5rem 0', fontSize: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}><Pill color="var(--primary)" /> {med.medicine_name || 'Medication'}</h3>
                 <span style={{ background: 'rgba(0,102,204,0.1)', color: 'var(--primary)', padding: '0.4rem 1rem', borderRadius: '20px', fontSize: '0.85rem', fontWeight: 600 }}>{med.dosage}</span>
               </div>
               <button className="auth-btn" title="Request Refill" style={{ background: 'transparent', border: '1px solid rgba(0,0,0,0.1)', color: 'var(--text-main)', padding: '0.6rem', width: 'auto', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                 <RefreshCcw size={18} />
               </button>
            </div>
            
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem', marginTop: '1.5rem', color: 'var(--text-muted)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <Clock size={18} /> <span><strong>Frequency:</strong> {med.frequency}</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <Calendar size={18} /> <span><strong>Duration:</strong> {med.duration}</span>
              </div>
            </div>
          </motion.div>
        ))}
      </div>
    </motion.div>
  );
}
