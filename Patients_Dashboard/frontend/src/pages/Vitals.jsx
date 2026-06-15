import React, { useEffect, useState } from 'react';
import { supabase } from '../supabaseClient';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, AreaChart, Area } from 'recharts';
import { Activity, Thermometer, Wind, Droplets } from 'lucide-react';
import { motion } from 'framer-motion';

export default function Vitals() {
  const [vitalsData, setVitalsData] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadData() {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        try {
          const res = await fetch(`${import.meta.env.VITE_API_URL}/api/patient/dashboard-data/${user.id}`);
          const data = await res.json();
          
          if (data.vitals && data.vitals.length > 0) {
            const mappedVitals = data.vitals.map(v => ({
              date: new Date(v.created_at).toLocaleDateString(undefined, {month: 'short', day:'numeric'}),
              systolic: v.blood_pressure_systolic,
              diastolic: v.blood_pressure_diastolic,
              pulse: v.heart_rate,
              glucose: v.blood_glucose
            })).reverse();
            setVitalsData(mappedVitals);
          } else {
            setVitalsData([]);
          }
        } catch (e) { console.error(e); }
      }
      setLoading(false);
    }
    loadData();
  }, []);

  if (loading) return <div>Loading records...</div>;

  return (
    <motion.div initial={{opacity:0}} animate={{opacity:1}} className="vitals-container">
      <div className="glass-panel" style={{ padding: '2rem', marginBottom: '2rem' }}>
        <h2 style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginTop: 0 }}><Activity color="var(--primary)" /> Blood Pressure Trends</h2>
        <div style={{ width: '100%', height: 350 }}>
          <ResponsiveContainer>
            <LineChart data={vitalsData} margin={{ top: 20, right: 30, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
              <XAxis dataKey="date" />
              <YAxis domain={['dataMin - 10', 'dataMax + 10']} />
              <Tooltip contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 10px 30px rgba(0,0,0,0.1)' }} />
              <Legend />
              <Line type="monotone" dataKey="systolic" stroke="#e63946" strokeWidth={3} dot={{ r: 5 }} activeDot={{ r: 8 }} />
              <Line type="monotone" dataKey="diastolic" stroke="#457b9d" strokeWidth={3} dot={{ r: 5 }} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: '2rem' }}>
        <div className="glass-panel" style={{ padding: '2rem' }}>
          <h2 style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginTop: 0 }}><Droplets color="var(--secondary)" /> Blood Glucose</h2>
          <div style={{ width: '100%', height: 250 }}>
            <ResponsiveContainer>
              <AreaChart data={vitalsData}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                <XAxis dataKey="date" />
                <YAxis domain={['dataMin - 5', 'dataMax + 5']} />
                <Tooltip contentStyle={{ borderRadius: '12px', border: 'none' }} />
                <Area type="monotone" dataKey="glucose" stroke="var(--secondary)" fill="rgba(0, 179, 134, 0.2)" strokeWidth={3} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="glass-panel" style={{ padding: '2rem' }}>
          <h2 style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginTop: 0 }}><Activity color="#f4a261" /> Heart Rate (Pulse)</h2>
          <div style={{ width: '100%', height: 250 }}>
            <ResponsiveContainer>
              <LineChart data={vitalsData}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                <XAxis dataKey="date" />
                <YAxis domain={['dataMin - 5', 'dataMax + 5']} />
                <Tooltip contentStyle={{ borderRadius: '12px', border: 'none' }} />
                <Line type="monotone" dataKey="pulse" stroke="#f4a261" strokeWidth={3} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </motion.div>
  );
}
