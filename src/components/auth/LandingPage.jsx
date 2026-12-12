import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import './Auth.css';

const QUOTES = [
  {
    text: '“Smart parking turns wasted city circles into effortless arrivals — reserve your space before you even start the engine.”',
    tag: '✨ SmartPark · Park Smart, Save Time',
  },
  {
    text: '“The best parking spot is the one already waiting for you.”',
    tag: '🚗 Seamless City Mobility · Instant QR Access',
  },
  {
    text: '“Less time searching, more time living — intelligent parking for modern drivers and owners.”',
    tag: '🅿️ Zero Stress · 24-Hour Fixed Booking',
  },
];

const HIGHLIGHTS = [
  {
    id: 'drivers',
    icon: '🚗',
    title: 'For Car Drivers',
    desc: 'View live empty slots, pick your spot, and get turn-by-turn Google Maps directions.',
    actionLabel: 'Book as Driver →',
    targetMode: 'login',
  },
  {
    id: 'owners',
    icon: '🏢',
    title: 'For Parking Owners',
    desc: 'Pin your lot on Google Maps, add slots manually in 1 click, and set a fixed 24-hour rate.',
    actionLabel: 'Manage as Owner →',
    targetMode: 'register',
  },
];

const LandingPage = ({ initialMode = null }) => {
  const [authMode, setAuthMode] = useState(initialMode); // null | 'login' | 'register'
  const [quoteIdx, setQuoteIdx] = useState(0);
  const [activeHighlight, setActiveHighlight] = useState('drivers');

  // Login state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Register state
  const [regData, setRegData] = useState({
    name: '',
    email: '',
    password: '',
    confirmPassword: '',
    phone: '',
    role: 'user',
  });

  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const { login, register } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    setAuthMode(initialMode);
    setError('');
  }, [initialMode]);

  const openMode = (mode) => {
    setError('');
    setAuthMode(mode);
  };

  const closeModal = () => {
    setError('');
    setAuthMode(null);
    navigate('/');
  };

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const userData = await login(loginEmail, loginPassword);
      navigate(userData.role === 'admin' ? '/admin' : '/dashboard');
    } catch (err) {
      const msg =
        err.response?.data?.detail ||
        err.response?.data?.message ||
        'Login failed. Please check your credentials.';
      setError(typeof msg === 'string' ? msg : JSON.stringify(msg));
    } finally {
      setLoading(false);
    }
  };

  const handleRegisterSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (regData.password !== regData.confirmPassword) {
      setError('Passwords do not match');
      return;
    }
    if (regData.password.length < 6) {
      setError('Password must be at least 6 characters');
      return;
    }
    setLoading(true);
    try {
      const userData = {
        name: regData.name,
        email: regData.email,
        password: regData.password,
        phone: regData.phone,
        role: regData.role,
      };
      const result = await register(userData);
      navigate(result.role === 'admin' ? '/admin' : '/dashboard');
    } catch (err) {
      const msg =
        err.response?.data?.detail ||
        err.response?.data?.message ||
        'Registration failed. Please try again.';
      setError(typeof msg === 'string' ? msg : JSON.stringify(msg));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <img src="/parking-hero.png" alt="" className="auth-bg-img" />

      {/* Top Interactive Bar with Login & Register */}
      <header className="auth-topbar">
        <div className="auth-topbar-inner">
          <button
            type="button"
            className="auth-topbar-brand"
            style={{ background: 'none', border: 'none', cursor: 'pointer' }}
            onClick={closeModal}
          >
            <div className="auth-logo-mark">🅿️</div>
            <div style={{ textAlign: 'left' }}>
              <div className="auth-logo-text" style={{ fontSize: '17px', lineHeight: 1.1 }}>SmartPark</div>
              <div style={{ fontSize: '10px', fontWeight: 700, color: 'var(--emerald-light)', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                Smart Parking System
              </div>
            </div>
          </button>

          <nav className="auth-topbar-actions">
            <button
              type="button"
              id="topbar-login-btn"
              className={`auth-nav-btn ${authMode === 'login' ? 'active' : ''}`}
              onClick={() => openMode('login')}
            >
              🔐 Login
            </button>
            <button
              type="button"
              id="topbar-register-btn"
              className={`auth-nav-btn ${authMode === 'register' ? 'active' : ''}`}
              onClick={() => openMode('register')}
            >
              ✨ Register
            </button>
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="auth-main">
        {!authMode ? (
          /* Interactive Landing View (NO Login/Register card shown until clicked!) */
          <section className="landing-hero fade-in" id="landing-hero">
            <div className="landing-pill">⚡ Smart City Parking · 24-Hour Fixed Booking</div>
            <h1 className="landing-title">
              Park Smarter, <span>Arrive Stress-Free</span>
            </h1>
            <p className="landing-subtitle">
              Discover available parking slots in real time, pin your parking lot on Google Maps,
              book a full 24-hour spot with Razorpay Demo, and check in with an instant QR ticket.
            </p>

            <div className="landing-cards">
              {HIGHLIGHTS.map((item) => (
                <div
                  key={item.id}
                  className={`landing-feature-card ${activeHighlight === item.id ? 'active' : ''}`}
                  onMouseEnter={() => setActiveHighlight(item.id)}
                  onClick={() => openMode(item.targetMode)}
                >
                  <div className="lfc-icon">{item.icon}</div>
                  <h3 className="lfc-title">{item.title}</h3>
                  <p className="lfc-desc">{item.desc}</p>
                  <span className="lfc-link">{item.actionLabel}</span>
                </div>
              ))}
            </div>
          </section>
        ) : (
          /* Centered Login / Register Card (shown when Login or Register is clicked in bar) */
          <div className={`auth-card ${authMode === 'register' ? 'wide' : ''} fade-in`} id="auth-modal-card">
            <button
              type="button"
              className="auth-card-close"
              onClick={closeModal}
              title="Close"
              aria-label="Close"
            >
              ✕
            </button>

            <div className="auth-header">
              <h1 className="auth-heading">
                {authMode === 'login' ? 'Welcome Back' : 'Create Account'}
              </h1>
              <p className="auth-subtitle">
                {authMode === 'login'
                  ? 'Sign in to manage parking slots or book your 24-hour spot'
                  : 'Join as a Car Driver or Parking Owner in seconds'}
              </p>
            </div>

            <div className="auth-tabs">
              <button
                type="button"
                className={`auth-tab ${authMode === 'login' ? 'active' : ''}`}
                onClick={() => openMode('login')}
              >
                🔐 Sign In
              </button>
              <button
                type="button"
                className={`auth-tab ${authMode === 'register' ? 'active' : ''}`}
                onClick={() => openMode('register')}
              >
                ✨ Register
              </button>
            </div>

            {error && <div className="alert alert-error">{error}</div>}

            {authMode === 'login' ? (
              <>
                <form onSubmit={handleLoginSubmit} className="auth-form" id="login-form">
                  <div className="form-group">
                    <label className="form-label">📧 Email Address</label>
                    <input
                      type="email"
                      className="form-input"
                      id="login-email"
                      placeholder="you@example.com"
                      value={loginEmail}
                      onChange={(e) => setLoginEmail(e.target.value)}
                      required
                      autoComplete="email"
                    />
                  </div>

                  <div className="form-group">
                    <label className="form-label">🔒 Password</label>
                    <input
                      type="password"
                      className="form-input"
                      id="login-password"
                      placeholder="Enter your password"
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      required
                      autoComplete="current-password"
                    />
                  </div>

                  <button
                    type="submit"
                    className="btn btn-primary btn-lg auth-btn"
                    id="login-submit"
                    disabled={loading}
                  >
                    {loading ? (
                      <span className="btn-loading">
                        <span className="btn-spinner"></span>
                        Signing in…
                      </span>
                    ) : '🚀 Sign In'}
                  </button>
                </form>

                <div className="auth-demo-box">
                  <div className="auth-demo-title">⚡ Quick Demo Fill</div>
                  <div className="auth-demo-actions">
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => {
                        setLoginEmail('admin@smartpark.com');
                        setLoginPassword('admin123');
                      }}
                    >
                      🏢 Demo Parking Owner
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => {
                        setLoginEmail('user@smartpark.com');
                        setLoginPassword('user123');
                      }}
                    >
                      🚗 Demo Car Driver
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <form onSubmit={handleRegisterSubmit} className="auth-form" id="register-form">
                <div className="form-group">
                  <label className="form-label">👤 Full Name</label>
                  <input
                    type="text"
                    className="form-input"
                    id="register-name"
                    placeholder="Your full name"
                    value={regData.name}
                    onChange={(e) => setRegData({ ...regData, name: e.target.value })}
                    required
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">📧 Email Address</label>
                  <input
                    type="email"
                    className="form-input"
                    id="register-email"
                    placeholder="you@example.com"
                    value={regData.email}
                    onChange={(e) => setRegData({ ...regData, email: e.target.value })}
                    required
                  />
                </div>

                <div className="form-row">
                  <div className="form-group">
                    <label className="form-label">🔒 Password</label>
                    <input
                      type="password"
                      className="form-input"
                      id="register-password"
                      placeholder="Min 6 characters"
                      value={regData.password}
                      onChange={(e) => setRegData({ ...regData, password: e.target.value })}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">🔒 Confirm Password</label>
                    <input
                      type="password"
                      className="form-input"
                      id="register-confirm-password"
                      placeholder="Re-enter password"
                      value={regData.confirmPassword}
                      onChange={(e) => setRegData({ ...regData, confirmPassword: e.target.value })}
                      required
                    />
                  </div>
                </div>

                <div className="form-row">
                  <div className="form-group">
                    <label className="form-label">📱 Phone Number</label>
                    <input
                      type="tel"
                      className="form-input"
                      id="register-phone"
                      placeholder="Your phone number"
                      value={regData.phone}
                      onChange={(e) => setRegData({ ...regData, phone: e.target.value })}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">🏷️ Account Role</label>
                    <select
                      className="form-input"
                      id="register-role"
                      value={regData.role}
                      onChange={(e) => setRegData({ ...regData, role: e.target.value })}
                    >
                      <option value="user">🚗 Car Owner</option>
                      <option value="admin">🏢 Parking Owner</option>
                    </select>
                  </div>
                </div>

                <button
                  type="submit"
                  className="btn btn-primary btn-lg auth-btn"
                  id="register-submit"
                  disabled={loading}
                >
                  {loading ? (
                    <span className="btn-loading">
                      <span className="btn-spinner"></span>
                      Creating account…
                    </span>
                  ) : '✨ Create Account'}
                </button>
              </form>
            )}
          </div>
        )}

        {/* Best Quote Below */}
        <div
          className="auth-quote-box fade-in"
          onClick={() => setQuoteIdx((i) => (i + 1) % QUOTES.length)}
          title="Click for next quote"
        >
          <p className="auth-quote-text">{QUOTES[quoteIdx].text}</p>
          <div className="auth-quote-sub">{QUOTES[quoteIdx].tag} · Click for next quote</div>
        </div>
      </main>
    </div>
  );
};

export default LandingPage;
