import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '../supabaseClient';
import { Eye, EyeOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';

export default function SignIn() {
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const navigate = useNavigate();

  const handleSignIn = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const { data, error: signInError } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    if (signInError) setError(signInError.message);
    else navigate('/dashboard');
    setLoading(false);
  };

  const handleGoogleSignIn = async () => {
    await supabase.auth.signInWithOAuth({
      provider: 'google',
    });
  };

  const handleForgotPassword = async (e) => {
    e.preventDefault();
    if (!email) {
      setError(t('auth.Please put your email'));
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`${import.meta.env.VITE_API_URL}/api/auth/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email })
      });
      const resData = await response.json();
      if (response.ok) {
        alert(resData.message || t('auth.Password reset email sent'));
      } else {
        setError(resData.detail || t('auth.Failed to send reset email'));
      }
    } catch (err) {
      setError(t('auth.Failed to connect'));
    }
    setLoading(false);
  };

  return (
    <div className="auth-container">
      <div className="auth-card glass-panel">
        <div className="text-center mb-4">
          <h2 className="auth-title">MediLink</h2>
          <p className="auth-subtitle">{t('auth.Patient Portal Access')}</p>
        </div>
        
        {error && <div className="error-message">{error}</div>}
        
        <form onSubmit={handleSignIn}>
          <div className="form-group">
            <label>{t('auth.Email Address')}</label>
            <input 
              type="email" 
              className="form-control" 
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required 
              placeholder="patient@example.com"
            />
          </div>
          <div className="form-group">
            <label>{t('auth.Password')}</label>
            <div className="password-wrapper">
              <input 
                type={showPassword ? "text" : "password"} 
                className="form-control" 
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required 
                placeholder="••••••••"
              />
              <button type="button" className="password-toggle" onClick={() => setShowPassword(!showPassword)}>
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>
          
          <div className="checkbox-group" style={{ justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <input type="checkbox" id="remember" defaultChecked={true} />
              <label htmlFor="remember">{t('auth.Remember me')}</label>
            </div>
            <a href="#" onClick={handleForgotPassword} className="link" style={{ fontSize: '0.85rem' }}>{t('auth.Forgot password?')}</a>
          </div>

          <button type="submit" className="btn btn-primary mt-4" disabled={loading}>
            {loading ? t('auth.Signing in...') : t('auth.Sign In')}
          </button>
        </form>

        <div className="divider">{t('auth.or continue with')}</div>

        <button type="button" className="btn btn-outline" onClick={handleGoogleSignIn}>
          <svg viewBox="0 0 24 24" width="20" height="20" xmlns="http://www.w3.org/2000/svg">
            <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
            <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
            <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
            <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
          </svg>
          Google
        </button>

        <p className="text-center mt-4" style={{ fontSize: '0.9rem' }}>
          {t('auth.Don\'t have an account?')} <Link to="/signup" className="link">{t('auth.Sign up')}</Link>
        </p>

        <div style={{ borderTop: '1px solid #eee', marginTop: '1.25rem', paddingTop: '1rem', textAlign: 'center' }}>
          <a
            href="http://localhost:5174"
            style={{
              fontSize: '0.82rem', color: '#0066cc', textDecoration: 'none', fontWeight: 600,
              display: 'inline-flex', alignItems: 'center', gap: 5,
            }}
          >
            🩺 دخول الأطباء
          </a>
        </div>
      </div>
    </div>
  );
}
