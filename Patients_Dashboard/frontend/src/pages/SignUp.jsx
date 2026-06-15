import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '../supabaseClient';
import { Eye, EyeOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';

export default function SignUp() {
  const { t } = useTranslation();
  const [formData, setFormData] = useState({
    fullName: '', phone: '', email: '', password: '', confirmPassword: ''
  });
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const navigate = useNavigate();

  const handleChange = (e) => setFormData({ ...formData, [e.target.name]: e.target.value });

  const handleSignUp = async (e) => {
    e.preventDefault();
    setError(null);
    if (formData.password !== formData.confirmPassword) {
      return setError(t('auth.Passwords do not match'));
    }
    setLoading(true);
    
    // Using Supabase Auth and passing metadata
    // Inside a real implementation, you'd setup a trigger in Postgres to automatically
    // insert to public.patients after raw_user_meta_data populates.
    const { data, error: signUpError } = await supabase.auth.signUp({
      email: formData.email,
      password: formData.password,
      options: {
        data: {
          full_name: formData.fullName,
          phone: formData.phone
        }
      }
    });

    if (signUpError) setError(signUpError.message);
    else {
      try {
        await fetch(`${import.meta.env.VITE_API_URL}/api/auth/sync-profile`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            auth_user_id: data.user.id,
            email: formData.email,
            full_name: formData.fullName,
            phone: formData.phone
          })
        });
      } catch (err) {
        console.error("Backend sync failed:", err);
      }
      alert(t('auth.Registration successful'));
      navigate('/dashboard');
    }
    setLoading(false);
  };

  return (
    <div className="auth-container">
      <div className="auth-card glass-panel" style={{ maxWidth: '500px' }}>
        <div className="text-center mb-4">
          <h2 className="auth-title">{t('auth.Create Account')}</h2>
          <p className="auth-subtitle">{t('auth.Join MediLink')}</p>
        </div>
        
        {error && <div className="error-message">{error}</div>}
        
        <form onSubmit={handleSignUp}>
          <div className="form-group">
            <label>{t('auth.Full Name')}</label>
            <input type="text" name="fullName" className="form-control" onChange={handleChange} required placeholder="John Doe" />
          </div>
          
          <div className="form-group">
            <label>{t('auth.Phone Number')}</label>
            <input type="tel" name="phone" className="form-control" onChange={handleChange} required placeholder="+1 234 567 890" />
          </div>

          <div className="form-group">
            <label>{t('auth.Email Address')}</label>
            <input type="email" name="email" className="form-control" onChange={handleChange} required placeholder="patient@example.com" />
          </div>
          
          <div className="flex-row">
            <div className="form-group">
              <label>{t('auth.Password')}</label>
              <div className="password-wrapper">
                <input type={showPassword ? "text" : "password"} name="password" className="form-control" onChange={handleChange} required placeholder="••••••••" />
                <button type="button" className="password-toggle" onClick={() => setShowPassword(!showPassword)}>
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>
            <div className="form-group">
              <label>{t('auth.Confirm Password')}</label>
              <div className="password-wrapper">
                <input type={showConfirmPassword ? "text" : "password"} name="confirmPassword" className="form-control" onChange={handleChange} required placeholder="••••••••" />
                <button type="button" className="password-toggle" onClick={() => setShowConfirmPassword(!showConfirmPassword)}>
                  {showConfirmPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>
          </div>

          <button type="submit" className="btn btn-primary mt-4" disabled={loading}>
            {loading ? t('auth.Creating Account...') : t('auth.Sign Up')}
          </button>
        </form>

        <p className="text-center mt-4" style={{ fontSize: '0.9rem' }}>
          {t('auth.Already have an account?')} <Link to="/" className="link">{t('auth.Sign in')}</Link>
        </p>
      </div>
    </div>
  );
}
