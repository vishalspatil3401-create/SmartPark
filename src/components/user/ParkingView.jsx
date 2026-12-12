import { useState, useEffect, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import axios from 'axios';
import SlotBooking from './SlotBooking';
import './User.css';

const sortSlots = (list) =>
  [...list].sort((a, b) => {
    const pA = a.slotNumber.replace(/\d+$/, '');
    const pB = b.slotNumber.replace(/\d+$/, '');
    if (pA !== pB) return pA.localeCompare(pB);
    const nA = parseInt(a.slotNumber.replace(/\D/g, ''), 10) || 0;
    const nB = parseInt(b.slotNumber.replace(/\D/g, ''), 10) || 0;
    return nA - nB;
  });

const ParkingView = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [parkingArea, setParkingArea] = useState(null);
  const [slots, setSlots] = useState([]);
  const [selectedFloor, setSelectedFloor] = useState('ALL');
  const [selectedSlot, setSelectedSlot] = useState(null);
  const [showBooking, setShowBooking] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchParkingArea();
    const interval = setInterval(fetchParkingArea, 2500);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const fetchParkingArea = async () => {
    try {
      const res = await axios.get(`/api/parking/${id}?t=${Date.now()}`);
      setParkingArea(res.data);
      setSlots(sortSlots(res.data.slots || []));
    } catch (err) {
      console.error('Failed to fetch parking area:', err);
    } finally {
      setLoading(false);
    }
  };

  const floorsList = useMemo(() => {
    const base = parkingArea?.floors || ['Ground Floor'];
    const fromSlots = slots.map((s) => s.floor || 'Ground Floor');
    return Array.from(new Set([...base, ...fromSlots]));
  }, [parkingArea, slots]);

  const visibleFloors = useMemo(() => {
    if (selectedFloor === 'ALL') return floorsList;
    return floorsList.filter((f) => f === selectedFloor);
  }, [floorsList, selectedFloor]);

  const handleSlotClick = (slot) => {
    if (slot.status === 'empty') {
      setSelectedSlot((prev) => (prev?._id === slot._id ? null : slot));
    }
  };

  const openNavigation = () => {
    if (parkingArea?.location) {
      const { lat, lng } = parkingArea.location;
      window.open(`https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`, '_blank');
    }
  };

  if (loading && !parkingArea) {
    return (
      <div className="user-loading">
        <div className="loader-spinner">
          <div className="spinner-ring"></div>
          <div className="spinner-ring"></div>
        </div>
        <p>Loading parking view</p>
      </div>
    );
  }

  if (!parkingArea) {
    return <div className="user-loading"><p>Parking area not found.</p></div>;
  }

  const available = slots.filter((s) => s.status === 'empty').length;
  const occupied = slots.filter((s) => s.status === 'occupied').length;
  const reserved = slots.filter((s) => s.status === 'reserved').length;

  return (
    <div className="parking-view">
      <style>{`
        .pv-body .slot-cell {
          border-radius: 14px;
          transition: all 0.2s ease;
          min-height: 74px;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 4px;
          font-size: 16px;
          font-weight: 700;
          backdrop-filter: blur(12px);
        }

        .pv-body .slot-cell-sub {
          font-size: 10px;
          text-transform: uppercase;
          letter-spacing: 0.06em;
          opacity: 0.85;
          font-weight: 600;
        }

        .pv-body .slot-cell.empty {
          background: rgba(16, 185, 129, 0.12);
          border: 1.5px solid rgba(16, 185, 129, 0.45);
          color: #34D399;
          cursor: pointer;
        }

        .pv-body .slot-cell.empty:hover {
          background: rgba(16, 185, 129, 0.25);
          border-color: #10B981;
          color: #FFFFFF;
          transform: translateY(-2px);
          box-shadow: 0 8px 20px rgba(16, 185, 129, 0.25);
        }

        .pv-body .slot-cell.occupied {
          background: rgba(239, 68, 68, 0.12);
          border: 1.5px solid rgba(239, 68, 68, 0.35);
          color: #FCA5A5;
          opacity: 0.75;
          cursor: not-allowed;
        }

        .pv-body .slot-cell.reserved {
          background: rgba(245, 158, 11, 0.12);
          border: 1.5px solid rgba(245, 158, 11, 0.35);
          color: #FCD34D;
          opacity: 0.8;
          cursor: not-allowed;
        }

        .pv-body .slot-cell.selected {
          background: linear-gradient(135deg, #10B981, #06B6D4);
          border: 2px solid #FFFFFF;
          color: #061018;
          transform: scale(1.04);
          box-shadow: 0 0 24px rgba(16, 185, 129, 0.45);
          cursor: pointer;
        }

        .pv-body .legend-dot { border-radius: 50%; }
        .pv-body .legend-dot.empty { background: #10B981; }
        .pv-body .legend-dot.occupied { background: #EF4444; }
        .pv-body .legend-dot.reserved { background: #F59E0B; }
      `}</style>

      {/* Strip header */}
      <div className="pv-strip">
        <div className="pv-strip-inner">
          <button className="pv-back" onClick={() => navigate('/dashboard')}>
            ← Back to Parking Areas
          </button>
          <h1 className="pv-title">{parkingArea.name}</h1>
          <p className="pv-location">
            📍 {parkingArea.location?.address || 'Location not specified'}
            {floorsList.length > 1 ? ` · 🏢 ${floorsList.length} Floors` : ''}
          </p>

          <div className="pv-meta-row">
            <div className="pv-meta-item">
              <span className="pv-meta-label">Fixed Rate (24 Hrs)</span>
              <span className="pv-meta-value">₹{parkingArea.pricePerHour} / day</span>
            </div>
            <div className="pv-meta-item">
              <span className="pv-meta-label">Available</span>
              <span className="pv-meta-value" style={{ color: 'var(--emerald-light)' }}>{available}</span>
            </div>
            <div className="pv-meta-item">
              <span className="pv-meta-label">Occupied</span>
              <span className="pv-meta-value" style={{ color: 'var(--rose-danger)' }}>{occupied}</span>
            </div>
            <div className="pv-meta-item">
              <span className="pv-meta-label">Reserved</span>
              <span className="pv-meta-value" style={{ color: 'var(--amber-warning)' }}>{reserved}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Slot grid */}
      <div className="pv-body">
        <div className="slot-legend">
          <div className="legend-item">
            <span className="legend-dot empty"></span>
            <span>Available — tap to select</span>
          </div>
          <div className="legend-item">
            <span className="legend-dot" style={{ background: '#06B6D4' }}></span>
            <span>Selected</span>
          </div>
          <div className="legend-item">
            <span className="legend-dot occupied"></span>
            <span>Occupied</span>
          </div>
          <div className="legend-item">
            <span className="legend-dot reserved"></span>
            <span>Reserved</span>
          </div>
        </div>

        {/* Multi-Floor Tabs */}
        {floorsList.length > 1 && (
          <div className="branch-filter-bar fade-in">
            <span className="branch-filter-label">🏢 Floor:</span>
            <button
              className={`branch-pill ${selectedFloor === 'ALL' ? 'active' : ''}`}
              onClick={() => setSelectedFloor('ALL')}
            >
              All Floors ({available} Free)
            </button>
            {floorsList.map((floor) => {
              const fAvail = slots.filter(
                (s) => (s.floor || 'Ground Floor') === floor && s.status === 'empty'
              ).length;
              return (
                <button
                  key={floor}
                  className={`branch-pill ${selectedFloor === floor ? 'active' : ''}`}
                  onClick={() => setSelectedFloor(floor)}
                >
                  {floor} ({fAvail} Free)
                </button>
              );
            })}
          </div>
        )}

        {slots.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">P</div>
            <h3>No Slots Added Yet</h3>
            <p>The parking owner has not added slots to this area yet.</p>
          </div>
        ) : (
          visibleFloors.map((floorName) => {
            const floorSlots = slots.filter((s) => (s.floor || 'Ground Floor') === floorName);
            const floorFree = floorSlots.filter((s) => s.status === 'empty').length;
            return (
              <div key={floorName} className="branch-group">
                {floorsList.length > 1 && (
                  <div className="branch-group-header">
                    <div className="branch-group-title">
                      <span>🏢</span>
                      <span>{floorName}</span>
                    </div>
                    <div className="branch-group-meta">
                      🟢 {floorFree}/{floorSlots.length} Free
                    </div>
                  </div>
                )}

                <div className="slot-grid">
                  {floorSlots.map((slot) => {
                    const isSelected = selectedSlot?._id === slot._id;
                    const cls = isSelected ? 'selected' : slot.status;
                    const label = isSelected
                      ? 'Selected'
                      : slot.status === 'empty'
                      ? 'Free'
                      : slot.status;
                    return (
                      <button
                        key={slot._id}
                        className={`slot-cell ${cls}`}
                        onClick={() => handleSlotClick(slot)}
                        disabled={slot.status !== 'empty' && !isSelected}
                        title={`Slot ${slot.slotNumber} (${floorName}) — ${slot.status}`}
                      >
                        <span>{slot.slotNumber}</span>
                        <span className="slot-cell-sub">{label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })
        )}

        <div className="pv-actions">
          <button
            className="btn btn-primary btn-lg"
            onClick={() => setShowBooking(true)}
            disabled={!selectedSlot}
          >
            {selectedSlot
              ? `Book Slot ${selectedSlot.slotNumber}${selectedSlot.floor ? ` (${selectedSlot.floor})` : ''} →`
              : 'Select an available slot'}
          </button>
          <button className="btn btn-secondary" onClick={openNavigation}>
            🗺️ Navigate to Parking
          </button>
        </div>
      </div>

      {showBooking && selectedSlot && (
        <SlotBooking
          slot={selectedSlot}
          parkingArea={parkingArea}
          onClose={() => setShowBooking(false)}
          onComplete={() => {
            setShowBooking(false);
            setSelectedSlot(null);
            fetchParkingArea();
          }}
        />
      )}
    </div>
  );
};

export default ParkingView;
