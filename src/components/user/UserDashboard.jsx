import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import ParkingCard from './ParkingCard';
import './User.css';

const UserDashboard = () => {
  const [parkingAreas, setParkingAreas] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedBranch, setSelectedBranch] = useState('ALL');
  const navigate = useNavigate();

  useEffect(() => {
    fetchParkingAreas();
  }, []);

  const fetchParkingAreas = async () => {
    try {
      const res = await axios.get('/api/parking');
      setParkingAreas(res.data);
    } catch (err) {
      console.error('Failed to fetch parking areas:', err);
    } finally {
      setLoading(false);
    }
  };

  const branches = useMemo(() => {
    const names = Array.from(new Set(parkingAreas.map((a) => a.branch || 'Main Branch')));
    return names.sort((a, b) => a.localeCompare(b));
  }, [parkingAreas]);

  const filteredAreas = useMemo(() => {
    return parkingAreas.filter((area) => {
      const branch = area.branch || 'Main Branch';
      const matchesBranch = selectedBranch === 'ALL' || branch === selectedBranch;
      const q = search.trim().toLowerCase();
      const matchesSearch =
        !q ||
        area.name.toLowerCase().includes(q) ||
        branch.toLowerCase().includes(q) ||
        (area.location?.address || '').toLowerCase().includes(q);
      return matchesBranch && matchesSearch;
    });
  }, [parkingAreas, search, selectedBranch]);

  const groupedByBranch = useMemo(() => {
    const groups = {};
    filteredAreas.forEach((area) => {
      const b = area.branch || 'Main Branch';
      if (!groups[b]) groups[b] = [];
      groups[b].push(area);
    });
    return Object.entries(groups).sort(([a], [b]) => a.localeCompare(b));
  }, [filteredAreas]);

  const totalSlots = parkingAreas.reduce((a, p) => a + (p.totalSlots || 0), 0);
  const availableSlots = parkingAreas.reduce((a, p) => a + (p.availableSlots || 0), 0);

  if (loading) {
    return (
      <div className="user-loading">
        <div className="loader-spinner">
          <div className="spinner-ring"></div>
          <div className="spinner-ring"></div>
        </div>
        <p>Finding parking areas…</p>
      </div>
    );
  }

  return (
    <div className="user-dashboard">
      {/* Hero Banner */}
      <div className="user-hero">
        <img
          src="/parking-hero.png"
          alt="SmartPark — Find Your Perfect Spot"
          className="hero-img"
        />
        <div className="hero-overlay">
          <h1 className="hero-headline">
            Find Your Perfect <span>Parking Spot</span>
          </h1>
          <p className="hero-sub">
            Browse parking branches, check live slot status, and book online with instant QR tickets.
          </p>
          <div className="hero-search">
            <input
              type="text"
              className="hero-search-input"
              id="search-parking"
              placeholder="🔍 Search by parking name, branch, or address…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <button className="hero-search-btn" type="button">Search</button>
          </div>
        </div>
      </div>

      {/* Stats Band */}
      <div className="user-stats-band">
        <div className="user-stats-inner">
          <div className="user-stat">
            <span className="us-value">🏬 {branches.length}</span>
            <span className="us-label">Branches</span>
          </div>
          <div className="user-stat">
            <span className="us-value">🏢 {parkingAreas.length}</span>
            <span className="us-label">Parking Areas</span>
          </div>
          <div className="user-stat">
            <span className="us-value">🟢 {availableSlots}</span>
            <span className="us-label">Available Slots</span>
          </div>
          <div className="user-stat">
            <span className="us-value">🅿️ {totalSlots}</span>
            <span className="us-label">Total Capacity</span>
          </div>
        </div>
      </div>

      {/* Parking Grid by Branch */}
      <div className="user-content">
        <div className="section-header">
          <h2>
            {search ? `🔎 Results for "${search}"` : '🏬 Browse Parking by Branch'}
          </h2>
          <span className="result-count">{filteredAreas.length} Found</span>
        </div>

        {/* Branch Tabs (shown when multiple branches exist) */}
        {branches.length > 1 && (
          <div className="branch-filter-bar fade-in">
            <span className="branch-filter-label">🏬 Branch:</span>
            <button
              className={`branch-pill ${selectedBranch === 'ALL' ? 'active' : ''}`}
              onClick={() => setSelectedBranch('ALL')}
            >
              All Branches ({parkingAreas.length})
            </button>
            {branches.map((branch) => {
              const count = parkingAreas.filter((a) => (a.branch || 'Main Branch') === branch).length;
              return (
                <button
                  key={branch}
                  className={`branch-pill ${selectedBranch === branch ? 'active' : ''}`}
                  onClick={() => setSelectedBranch(branch)}
                >
                  📍 {branch} ({count})
                </button>
              );
            })}
          </div>
        )}

        {filteredAreas.length === 0 ? (
          <div className="empty-state fade-in">
            <div className="empty-icon">🚗</div>
            <h3>No Parking Areas Found</h3>
            <p>
              {search
                ? 'Try clearing your search or selecting All Branches.'
                : 'No parking areas are available at the moment.'}
            </p>
          </div>
        ) : branches.length <= 1 ? (
          <div className="user-grid">
            {filteredAreas.map((area, index) => (
              <ParkingCard
                key={area._id}
                area={area}
                onClick={() => navigate(`/parking/${area._id}`)}
                delay={index * 0.05}
              />
            ))}
          </div>
        ) : (
          groupedByBranch.map(([branchName, areas]) => {
            const branchAvail = areas.reduce((s, a) => s + (a.availableSlots || 0), 0);
            const branchTotal = areas.reduce((s, a) => s + (a.totalSlots || 0), 0);
            return (
              <div key={branchName} className="branch-group fade-in">
                <div className="branch-group-header">
                  <div className="branch-group-title">
                    <span>🏬</span>
                    <span>{branchName}</span>
                  </div>
                  <div className="branch-group-meta">
                    🚗 {areas.length} {areas.length === 1 ? 'Area' : 'Areas'} · 🟢 {branchAvail}/{branchTotal} Slots Available
                  </div>
                </div>

                <div className="user-grid">
                  {areas.map((area, index) => (
                    <ParkingCard
                      key={area._id}
                      area={area}
                      onClick={() => navigate(`/parking/${area._id}`)}
                      delay={index * 0.05}
                    />
                  ))}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

export default UserDashboard;
