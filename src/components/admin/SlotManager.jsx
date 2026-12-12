import { useState, useEffect, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import axios from 'axios';
import './Admin.css';

const sortSlots = (list) =>
  [...list].sort((a, b) => {
    const pA = a.slotNumber.replace(/\d+$/, '');
    const pB = b.slotNumber.replace(/\d+$/, '');
    if (pA !== pB) return pA.localeCompare(pB);
    const nA = parseInt(a.slotNumber.replace(/\D/g, ''), 10) || 0;
    const nB = parseInt(b.slotNumber.replace(/\D/g, ''), 10) || 0;
    return nA - nB;
  });

const SlotManager = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [parkingArea, setParkingArea] = useState(null);
  const [slots, setSlots] = useState([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(null);
  const [aiStatus, setAiStatus] = useState(null);
  const [scanning, setScanning] = useState(false);

  // Floor & manual slot builder state
  const [selectedFloorTab, setSelectedFloorTab] = useState('ALL');
  const [targetFloor, setTargetFloor] = useState('Ground Floor');
  const [singleSlotName, setSingleSlotName] = useState('');
  const [bulkPrefix, setBulkPrefix] = useState('A');
  const [bulkCount, setBulkCount] = useState(5);
  const [addingSlots, setAddingSlots] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  useEffect(() => {
    fetchData();
    const interval = setInterval(fetchData, 2500);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const fetchData = async () => {
    try {
      const [parkingRes, statusRes] = await Promise.allSettled([
        axios.get(`/api/parking/${id}?t=${Date.now()}`),
        axios.get(`/api/yolo/status?area_id=${id}&t=${Date.now()}`),
      ]);
      if (parkingRes.status === 'fulfilled') {
        const data = parkingRes.value.data;
        setParkingArea(data);
        setSlots(sortSlots(data.slots || []));
        const areaFloors = data.floors || ['Ground Floor'];
        setTargetFloor((prev) => (prev === 'Ground Floor' && areaFloors.length > 1 ? areaFloors[0] : prev));
      }
      if (statusRes.status === 'fulfilled') {
        setAiStatus(statusRes.value.data);
      }
    } catch (error) {
      console.error('Failed to fetch data:', error);
    } finally {
      setLoading(false);
    }
  };

  const floorsList = useMemo(() => {
    const base = parkingArea?.floors || ['Ground Floor'];
    const fromSlots = slots.map((s) => s.floor || 'Ground Floor');
    return Array.from(new Set([...base, ...fromSlots]));
  }, [parkingArea, slots]);

  const addSingleSlot = async (e) => {
    e.preventDefault();
    const name = singleSlotName.trim().toUpperCase();
    const floorName = targetFloor.trim() || 'Ground Floor';
    if (!name) return;
    if (slots.some((s) => s.slotNumber.toUpperCase() === name)) {
      setFeedback({ type: 'error', text: `Slot "${name}" already exists.` });
      return;
    }

    setAddingSlots(true);
    setFeedback({ type: '', text: '' });
    try {
      await axios.post(`/api/parking/${id}/slots`, {
        slots: [{ slotNumber: name, floor: floorName, coordinates: [] }],
      });
      setSingleSlotName('');
      setFeedback({ type: 'success', text: `Added slot ${name} on ${floorName}.` });
      await fetchData();
    } catch (err) {
      setFeedback({ type: 'error', text: err.response?.data?.detail || 'Failed to add slot.' });
    } finally {
      setAddingSlots(false);
    }
  };

  const addBulkSlots = async (e) => {
    e.preventDefault();
    const prefix = (bulkPrefix || 'A').trim().toUpperCase();
    const floorName = targetFloor.trim() || 'Ground Floor';
    const count = Math.max(1, Math.min(50, parseInt(bulkCount, 10) || 1));

    const existingNums = slots
      .filter((s) => s.slotNumber.toUpperCase().startsWith(prefix))
      .map((s) => parseInt(s.slotNumber.slice(prefix.length), 10))
      .filter((n) => !Number.isNaN(n));
    const startNum = existingNums.length > 0 ? Math.max(...existingNums) + 1 : 1;

    const newSlots = [];
    for (let i = 0; i < count; i++) {
      newSlots.push({ slotNumber: `${prefix}${startNum + i}`, floor: floorName, coordinates: [] });
    }

    setAddingSlots(true);
    setFeedback({ type: '', text: '' });
    try {
      await axios.post(`/api/parking/${id}/slots`, { slots: newSlots });
      setFeedback({
        type: 'success',
        text: `Added ${count} slots (${newSlots[0].slotNumber}–${newSlots[newSlots.length - 1].slotNumber}) on ${floorName}.`,
      });
      await fetchData();
    } catch (err) {
      setFeedback({ type: 'error', text: err.response?.data?.detail || 'Failed to generate slots.' });
    } finally {
      setAddingSlots(false);
    }
  };

  const deleteSlot = async (slotId, slotNumber) => {
    setActionLoading(slotId);
    try {
      await axios.delete(`/api/parking/${id}/slots/${slotId}`);
      setFeedback({ type: 'success', text: `Removed slot ${slotNumber}.` });
      await fetchData();
    } catch (error) {
      console.error('Failed to delete slot:', error);
      setFeedback({ type: 'error', text: `Could not delete slot ${slotNumber}.` });
    } finally {
      setActionLoading(null);
    }
  };

  const freeSlot = async (slotId) => {
    setActionLoading(slotId);
    try {
      await axios.put(`/api/parking/${id}/slots/${slotId}/free`);
      await fetchData();
    } catch (error) {
      console.error('Failed to free slot:', error);
    } finally {
      setActionLoading(null);
    }
  };

  const toggleSlotStatus = async (slotId, currentStatus) => {
    const newStatus = currentStatus === 'occupied' ? 'empty' : 'occupied';
    setActionLoading(slotId);
    try {
      await axios.put(`/api/parking/${id}/slots/${slotId}/status`, { status: newStatus });
      await fetchData();
    } catch (error) {
      console.error('Failed to update slot:', error);
    } finally {
      setActionLoading(null);
    }
  };

  const triggerScanNow = async () => {
    setScanning(true);
    try {
      await axios.post(`/api/yolo/scan/${id}`);
      await fetchData();
    } catch (error) {
      console.error('Manual AI scan failed:', error);
    } finally {
      setScanning(false);
    }
  };

  const visibleFloors = useMemo(() => {
    if (selectedFloorTab === 'ALL') return floorsList;
    return floorsList.filter((f) => f === selectedFloorTab);
  }, [floorsList, selectedFloorTab]);

  if (loading) {
    return <div className="admin-loading"><p>Loading slots...</p></div>;
  }

  const emptySlots = slots.filter((s) => s.status === 'empty');
  const occupiedSlots = slots.filter((s) => s.status === 'occupied');
  const reservedSlots = slots.filter((s) => s.status === 'reserved');
  const hasCamera = Boolean(parkingArea?.cctvUrl);

  return (
    <div className="slot-manager-page">
      <div className="sm-header fade-in">
        <div className="sm-header-inner">
          <button onClick={() => navigate('/admin')} className="pf-back">← Back to Dashboard</button>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: '16px' }}>
            <div>
              <h1 className="sm-title">{parkingArea?.name}</h1>
              <p className="sm-subtitle" style={{ color: 'var(--text-muted)', fontSize: '14px' }}>
                📍 {parkingArea?.location?.address || 'Manage slots, floors, and availability'}
                {floorsList.length > 1 ? ` · 🏢 ${floorsList.length} Floors` : ''}
              </p>
            </div>
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
              <button onClick={() => navigate(`/admin/parking/${id}/bookings`)} className="btn btn-secondary btn-sm">
                📋 View Bookings
              </button>
              <button onClick={() => navigate(`/admin/parking/${id}/edit`)} className="btn btn-outline btn-sm">
                ✏️ Edit Details
              </button>
              {hasCamera && (
                <button onClick={() => navigate(`/admin/parking/${id}/slots`)} className="btn btn-outline btn-sm">
                  📷 Draw on CCTV
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="container">
        {/* Stats */}
        <div className="stats-grid fade-in">
          <div className="stat-card">
            <div className="stat-value" style={{ color: 'var(--emerald-light)' }}>{emptySlots.length}</div>
            <div className="stat-label">🟢 Available</div>
          </div>
          <div className="stat-card">
            <div className="stat-value" style={{ color: 'var(--rose-danger)' }}>{occupiedSlots.length}</div>
            <div className="stat-label">🔴 Occupied</div>
          </div>
          <div className="stat-card">
            <div className="stat-value" style={{ color: 'var(--amber-warning)' }}>{reservedSlots.length}</div>
            <div className="stat-label">🟡 Reserved</div>
          </div>
          <div className="stat-card">
            <div className="stat-value">{slots.length}</div>
            <div className="stat-label">🅿️ Total Slots</div>
          </div>
        </div>

        {/* Quick Manual Slot Builder */}
        <div className="quick-slot-builder fade-in">
          <div className="qsb-header">
            <div>
              <div className="qsb-title">🎛️ Add Slots Manually (Single or Multi-Floor)</div>
              <div className="qsb-sub">Choose a floor, then add a single slot or generate multiple slots in one click.</div>
            </div>

            {hasCamera ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                {aiStatus?.area?.status === 'yolo_unreachable' || aiStatus?.yoloReachable === false ? (
                  <span className="badge badge-danger">YOLO Service Offline</span>
                ) : aiStatus?.area?.status === 'error' ? (
                  <span className="badge badge-danger" title={aiStatus.area.error}>CCTV Feed Error</span>
                ) : (
                  <span className="badge badge-success">AI Camera Auto-Detect Active</span>
                )}
                <button onClick={triggerScanNow} className="btn btn-outline btn-sm" disabled={scanning}>
                  {scanning ? 'Scanning…' : 'Scan Now'}
                </button>
              </div>
            ) : (
              <span className="badge badge-success">Manual Mode Active</span>
            )}
          </div>

          {feedback.text && (
            <div className={`alert ${feedback.type === 'error' ? 'alert-error' : 'alert-success'}`} style={{ marginBottom: '16px' }}>
              {feedback.text}
            </div>
          )}

          {/* Target Floor Picker */}
          <div style={{ marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <span className="qsb-box-label" style={{ marginBottom: 0 }}>🏢 Target Floor:</span>
            <input
              type="text"
              className="form-input"
              style={{ maxWidth: '220px', padding: '8px 14px' }}
              list="floor-suggestions"
              value={targetFloor}
              onChange={(e) => setTargetFloor(e.target.value)}
              placeholder="e.g. Floor 1 or Basement 1"
              id="target-floor-input"
            />
            <datalist id="floor-suggestions">
              {floorsList.map((f) => (
                <option key={f} value={f} />
              ))}
              <option value="Basement 1" />
              <option value="Ground Floor" />
              <option value="Floor 1" />
              <option value="Floor 2" />
              <option value="Floor 3" />
            </datalist>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              {floorsList.map((f) => (
                <button
                  key={f}
                  type="button"
                  className={`lp-preset-chip ${targetFloor === f ? 'active' : ''}`}
                  onClick={() => setTargetFloor(f)}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>

          <div className="qsb-forms">
            <form onSubmit={addSingleSlot} className="qsb-box">
              <label className="qsb-box-label">Add Single Slot ({targetFloor || 'Ground Floor'})</label>
              <div className="qsb-row">
                <input
                  type="text"
                  className="form-input"
                  placeholder="Slot # (e.g. F2-A1, VIP-1)"
                  value={singleSlotName}
                  onChange={(e) => setSingleSlotName(e.target.value)}
                  id="quick-single-slot-input"
                />
                <button type="submit" className="btn btn-primary btn-sm" disabled={addingSlots || !singleSlotName.trim()}>
                  + Add Slot
                </button>
              </div>
            </form>

            <form onSubmit={addBulkSlots} className="qsb-box">
              <label className="qsb-box-label">Quick Generate Multiple Slots ({targetFloor || 'Ground Floor'})</label>
              <div className="qsb-row">
                <input
                  type="text"
                  className="form-input"
                  style={{ maxWidth: '110px' }}
                  placeholder="Prefix (A)"
                  value={bulkPrefix}
                  onChange={(e) => setBulkPrefix(e.target.value)}
                  maxLength={8}
                  title="Slot prefix"
                />
                <input
                  type="number"
                  className="form-input"
                  style={{ maxWidth: '100px' }}
                  min={1}
                  max={50}
                  value={bulkCount}
                  onChange={(e) => setBulkCount(e.target.value)}
                  title="How many slots to add"
                />
                <button type="submit" className="btn btn-primary btn-sm" disabled={addingSlots} id="bulk-add-slots-btn">
                  ⚡ Add {Math.max(1, Math.min(50, parseInt(bulkCount, 10) || 1))} Slots
                </button>
              </div>
            </form>
          </div>
        </div>

        {/* Floor Filter Bar (shown when multiple floors exist) */}
        {floorsList.length > 1 && (
          <div className="branch-filter-bar fade-in">
            <span className="branch-filter-label">🏢 Floor:</span>
            <button
              className={`branch-pill ${selectedFloorTab === 'ALL' ? 'active' : ''}`}
              onClick={() => setSelectedFloorTab('ALL')}
            >
              All Floors ({slots.length})
            </button>
            {floorsList.map((floor) => {
              const count = slots.filter((s) => (s.floor || 'Ground Floor') === floor).length;
              return (
                <button
                  key={floor}
                  className={`branch-pill ${selectedFloorTab === floor ? 'active' : ''}`}
                  onClick={() => setSelectedFloorTab(floor)}
                >
                  {floor} ({count})
                </button>
              );
            })}
          </div>
        )}

        {/* Slots Grid (grouped by floor when multi-floor) */}
        {slots.length === 0 ? (
          <div className="empty-state fade-in">
            <div className="empty-icon">P</div>
            <h3>No Slots Yet</h3>
            <p>Pick a floor above and use "Add Single Slot" or "Quick Generate Multiple Slots" to create your parking bays.</p>
          </div>
        ) : (
          visibleFloors.map((floorName) => {
            const floorSlots = slots.filter((s) => (s.floor || 'Ground Floor') === floorName);
            const floorFree = floorSlots.filter((s) => s.status === 'empty').length;
            return (
              <div key={floorName} className="branch-group fade-in">
                {floorsList.length > 1 && (
                  <div className="branch-group-header">
                    <div className="branch-group-title">
                      <span>🏢</span>
                      <span>{floorName}</span>
                    </div>
                    <div className="branch-group-meta">
                      🟢 {floorFree}/{floorSlots.length} Slots Available
                    </div>
                  </div>
                )}

                {floorSlots.length === 0 ? (
                  <div className="empty-state" style={{ padding: '24px' }}>
                    <p>No slots on {floorName} yet. Select "{floorName}" above to add slots.</p>
                  </div>
                ) : (
                  <div className="manager-slots-grid">
                    {floorSlots.map((slot) => (
                      <div key={slot._id} className={`manager-slot-card ${slot.status}`}>
                        <div className="msc-header">
                          <span className={`msc-status-indicator ${slot.status}`}></span>
                          <h3 className="msc-number">{slot.slotNumber}</h3>
                          <span
                            className={`badge badge-${
                              slot.status === 'empty' ? 'success' : slot.status === 'occupied' ? 'danger' : 'neutral'
                            }`}
                          >
                            {slot.status === 'empty' ? 'Available' : slot.status}
                          </span>
                        </div>

                        <div className="msc-actions">
                          {slot.status === 'reserved' ? (
                            <button
                              onClick={() => freeSlot(slot._id)}
                              className="btn btn-secondary btn-sm"
                              disabled={actionLoading === slot._id}
                              id={`free-slot-${slot.slotNumber}`}
                            >
                              {actionLoading === slot._id ? '⏳…' : '🔓 Free Slot'}
                            </button>
                          ) : (
                            <>
                              <button
                                onClick={() => toggleSlotStatus(slot._id, slot.status)}
                                className={`btn btn-sm ${slot.status === 'occupied' ? 'btn-outline' : 'btn-danger'}`}
                                disabled={actionLoading === slot._id}
                              >
                                {actionLoading === slot._id
                                  ? '⏳…'
                                  : slot.status === 'occupied'
                                  ? '✅ Mark Free'
                                  : '🚗 Occupied'}
                              </button>
                              <button
                                onClick={() => deleteSlot(slot._id, slot.slotNumber)}
                                className="slot-delete-icon-btn"
                                disabled={actionLoading === slot._id}
                                title={`Delete slot ${slot.slotNumber}`}
                              >
                                🗑️
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

export default SlotManager;
