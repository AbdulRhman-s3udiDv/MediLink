import React, { useEffect, useState } from 'react';
import { supabase } from '../supabaseClient';
import { FileText, Download, AlertCircle } from 'lucide-react';
import { motion } from 'framer-motion';

export default function LabResults() {
  const [labs, setLabs] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadData() {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        try {
          const res = await fetch(`${import.meta.env.VITE_API_URL}/api/patient/dashboard-data/${user.id}`);
          const data = await res.json();
          setLabs(data.labs || []);
        } catch (e) {
          console.error(e);
        }
      }
      setLoading(false);
    }
    loadData();
  }, []);

  if (loading) return <div>Loading results...</div>;

  return (
    <motion.div initial={{opacity:0}} animate={{opacity:1}}>
      <div className="glass-panel" style={{ overflow: 'hidden', padding: 0 }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
          <thead style={{ background: 'rgba(0,0,0,0.02)' }}>
            <tr>
              <th style={{ padding: '1.2rem', color: 'var(--text-muted)', fontWeight: 600 }}>Test Name</th>
              <th style={{ padding: '1.2rem', color: 'var(--text-muted)', fontWeight: 600 }}>Date</th>
              <th style={{ padding: '1.2rem', color: 'var(--text-muted)', fontWeight: 600 }}>Status</th>
              <th style={{ padding: '1.2rem', color: 'var(--text-muted)', fontWeight: 600 }}>Summary</th>
              <th style={{ padding: '1.2rem', color: 'var(--text-muted)', fontWeight: 600 }}>Action</th>
            </tr>
          </thead>
          <tbody>
            {labs.map((lab, i) => (
              <motion.tr 
                key={i}
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: i * 0.1 }}
                style={{ borderTop: '1px solid var(--glass-border)', transition: 'background 0.2s' }}
              >
                <td style={{ padding: '1.2rem', fontWeight: 500, display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <div style={{ background: 'rgba(0,102,204,0.1)', padding: '0.5rem', borderRadius: '8px' }}>
                    <FileText size={20} color="var(--primary)" />
                  </div>
                  {lab.test_name}
                </td>
                <td style={{ padding: '1.2rem', color: 'var(--text-muted)' }}>{lab.date || new Date(lab.created_at).toLocaleDateString()}</td>
                <td style={{ padding: '1.2rem' }}>
                  <span style={{ 
                    padding: '0.4rem 0.8rem', 
                    borderRadius: '20px', 
                    fontSize: '0.85rem', 
                    fontWeight: 600,
                    background: lab.status === 'Pending' ? 'rgba(244, 162, 97, 0.1)' : 'rgba(0, 179, 134, 0.1)',
                    color: lab.status === 'Pending' ? '#f4a261' : 'var(--secondary)'
                  }}>
                    {lab.status}
                  </span>
                </td>
                <td style={{ padding: '1.2rem', color: 'var(--text-muted)' }}>
                   {lab.status === 'Pending' ? <span style={{display: 'flex', alignItems: 'center', gap: '0.4rem'}}><AlertCircle size={15}/> Processing</span> : lab.result_summary}
                </td>
                <td style={{ padding: '1.2rem' }}>
                  <button className="auth-btn" disabled={lab.status === 'Pending'} style={{ background: lab.status === 'Pending' ? '#ccc' : 'var(--primary)', padding: '0.6rem 1rem', width: 'auto', borderRadius: '8px', opacity: lab.status === 'Pending' ? 0.5 : 1 }}>
                    <Download size={18} />
                  </button>
                </td>
              </motion.tr>
            ))}
          </tbody>
        </table>
      </div>
    </motion.div>
  );
}
