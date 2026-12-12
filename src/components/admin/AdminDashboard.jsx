import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import axios from 'axios';
import { useAuth } from '../../context/AuthContext';
import './Admin.css';

const AdminDashboard = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [parkingAreas, setParkingAreas] = useState([]);
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState(null);
  const [stats, setStats] = useState({
    totalSlots: 0,
    availableSlots: 0,
    totalBookings: 0,
    totalRevenue: 0,
  });

  useEffect(() => {
    fetchParkingAreas();
  }, []);

  const fetchParkingAreas = async () => {
    try {
      const res = await axios.get('/api/parking/my');
      setParkingAreas(res.data);

      const totalSlots = res.data.reduce((a, p) => a + (p.totalSlots || 0), 0);
      const availableSlots = res.data.reduce((a, p) => a + (p.availableSlots || 0), 0);

      let totalBookings = 0;
      let totalRevenue = 0;
      for (const area of res.data) {
        try {
          const br = await axios.get(`/api/booking/parking/${area._id}`);
          totalBookings += br.data.length;
          totalRevenue += br.data.reduce((a, b) => a + (b.amount || 0), 0);
        } catch {
          // ignore
        }
      }

      setStats({ totalSlots, availableSlots, totalBookings, totalRevenue });
    } catch (err) {
      console.error('Failed to fetch parking areas:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteArea = async (areaId, name) => {
    if (!window.confirm(`Delete "${name}" and all its slots?`)) return;
    setDeletingId(areaId);
    try {
      await axios.delete(`/api/parking/${areaId}`);
      await fetchParkingAreas();
    } catch (err) {
      console.error('Failed to delete parking area:', err);
    } finally {
      setDeletingId(null);
    }
  };

  if (loading) {
    return (
      <div className="admin-loading">
        <div className="loader-spinner">
          <div className="spinner-ring"></div>
          <div className="spinner-ring"></div>
        </div>
        <p>Loading Owner Dashboard…</p>
      </div>
    );
  }

  return (
    <div className="admin-dashboard">
      {/* Header strip */}
      <div className="dashboard-strip">
        <div className="dashboard-strip-inner">
          <div>
            <h1 className="dashboard-title">🏢 {user?.name}</h1>
            <p className="dashboard-subtitle">Parking Owner Portal · Slot &amp; Booking Control</p>
          </div>
          <Link to="/admin/parking/new" className="btn btn-primary" id="add-parking-btn">
            ➕ Add Parking Area
          </Link>
        </div>
      </div>

      <div className="dashboard-content">
        {/* Stats grid */}
        <div className="stats-grid fade-in">
          <div className="stat-card">
            <div className="stat-icon">🏢</div>
            <div className="stat-value">{parkingAreas.length}</div>
            <div className="stat-label">Parking Areas</div>
          </div>
          <div className="stat-card">
            <div className="stat-icon">🅿️</div>
            <div className="stat-value">{stats.totalSlots}</div>
            <div className="stat-label">Total Slots</div>
          </div>
          <div className="stat-card">
            <div className="stat-icon">✅</div>
            <div className="stat-value" style={{ color: 'var(--emerald-light)' }}>{stats.availableSlots}</div>
            <div className="stat-label">Available Now</div>
          </div>
          <div className="stat-card">
            <div className="stat-icon">🎫</div>
            <div className="stat-value">{stats.totalBookings}</div>
            <div className="stat-label">Bookings</div>
          </div>
          <div className="stat-card">
            <div className="stat-icon">💰</div>
            <div className="stat-value" style={{ color: 'var(--emerald-light)' }}>₹{stats.totalRevenue}</div>
            <div className="stat-label">Total Revenue</div>
          </div>
        </div>

        {/* Section header */}
        <div className="section-header">
          <h2>🅿️ Your Parking Areas</h2>
          <span className="result-count">
            {parkingAreas.length} {parkingAreas.length === 1 ? 'Area' : 'Areas'}
          </span>
        </div>

        {parkingAreas.length === 0 ? (
          <div className="empty-state fade-in">
            <div className="empty-icon">🅿️</div>
            <h3>No Parking Areas Yet</h3>
            <p>Create your first parking area, pin its location on Google Maps, and generate slots manually.</p>
            <Link to="/admin/parking/new" className="btn btn-primary">
              ➕ Create Parking Area
            </Link>
          </div>
        ) : (
          <div className="parking-grid">
            {parkingAreas.map((area, index) => (
              <div
                key={area._id}
                className="admin-parking-card fade-in"
                style={{ animationDelay: `${index * 0.05}s` }}
              >
                <div className="apc-header">
                  <div className="apc-info">
                    <h3>🅿️ {area.name}</h3>
                    <p className="apc-location">
                      📍 {area.location?.address || 'No address provided'}
                    </p>
                  </div>
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    {area.totalFloors > 1 && (
                      <span className="badge badge-warning">🏢 {area.totalFloors} Floors</span>
                    )}
                    <span className={`badge ${area.cctvUrl ? 'badge-info' : 'badge-success'}`}>
                      {area.cctvUrl ? '📷 AI Camera' : '🎛️ Manual Slots'}
                    </span>
                  </div>
                </div>

                <div className="apc-stats">
                  <div className="apc-stat">
                    <span className="apc-stat-value">{area.totalSlots || 0}</span>
                    <span className="apc-stat-label">🅿️ Total</span>
                  </div>
                  <div className="apc-stat">
                    <span className="apc-stat-value available">{area.availableSlots || 0}</span>
                    <span className="apc-stat-label">🟢 Free</span>
                  </div>
                  <div className="apc-stat">
                    <span className="apc-stat-value occupied">{area.occupiedSlots || 0}</span>
                    <span className="apc-stat-label">🔴 Occupied</span>
                  </div>
                  <div className="apc-stat">
                    <span className="apc-stat-value reserved">{area.reservedSlots || 0}</span>
                    <span className="apc-stat-label">🟡 Reserved</span>
                  </div>
                </div>

                <div className="apc-price">💳 Fixed Price: ₹{area.pricePerHour} / 24 Hours (Full Day)</div>

                <div className="apc-actions">
                  <button
                    onClick={() => navigate(`/admin/parking/${area._id}/manage`)}
                    className="btn btn-primary btn-sm"
                  >
                    🎛️ Manage Slots
                  </button>
                  <button
                    onClick={() => navigate(`/admin/parking/${area._id}/bookings`)}
                    className="btn btn-secondary btn-sm"
                  >
                    📋 Bookings
                  </button>
                  <button
                    onClick={() => navigate(`/admin/parking/${area._id}/edit`)}
                    className="btn btn-outline btn-sm"
                  >
                    ✏️ Edit
                  </button>
                  <button
                    onClick={() => handleDeleteArea(area._id, area.name)}
                    className="btn btn-danger btn-sm"
                    disabled={deletingId === area._id}
                  >
                    {deletingId === area._id ? '⏳…' : '🗑️ Delete'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default AdminDashboard;
