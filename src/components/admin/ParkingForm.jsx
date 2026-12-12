import { useState, useEffect, useCallback } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import axios from 'axios';
import LocationPicker from './LocationPicker';
import './Admin.css';

const buildFloorNames = (count) => {
  const n = Math.max(1, Math.min(20, parseInt(count, 10) || 1));
  if (n === 1) return ['Ground Floor'];
  return Array.from({ length: n }, (_, i) => `Floor ${i + 1}`);
};

const ParkingForm = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const isEdit = Boolean(id);

  const [formData, setFormData] = useState({
    name: '',
    address: 'MG Road, Bengaluru, Karnataka',
    lat: '12.971600',
    lng: '77.594600',
    cctvUrl: '',
    pricePerHour: 50,
    image: '',
    isMultiFloor: false,
    totalFloors: 2,
    floorsText: 'Floor 1, Floor 2',
    initialSlots: 6,
    slotPrefix: 'A',
  });
  const [showCameraOption, setShowCameraOption] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const fetchParkingArea = useCallback(async () => {
    try {
      const res = await axios.get(`/api/parking/${id}`);
      const hasCamera = Boolean(res.data.cctvUrl);
      const loadedFloors = res.data.floors || buildFloorNames(res.data.totalFloors || 1);
      const multi = loadedFloors.length > 1;
      setShowCameraOption(hasCamera);
      setFormData((prev) => ({
        ...prev,
        name: res.data.name || '',
        address: res.data.location?.address || '',
        lat: res.data.location?.lat != null ? String(res.data.location.lat) : '12.971600',
        lng: res.data.location?.lng != null ? String(res.data.location.lng) : '77.594600',
        cctvUrl: res.data.cctvUrl || '',
        pricePerHour: res.data.pricePerHour || 50,
        image: res.data.image || '',
        isMultiFloor: multi,
        totalFloors: loadedFloors.length,
        floorsText: loadedFloors.join(', '),
      }));
    } catch {
      setError('Failed to load parking area');
    }
  }, [id]);

  useEffect(() => {
    if (isEdit) fetchParkingArea();
  }, [isEdit, fetchParkingArea]);

  const cleanImageUrl = (url) => {
    if (!url) return '';
    try {
      if (url.includes('imgurl=')) {
        const match = url.match(/imgurl=([^&]+)/);
        if (match && match[1]) return decodeURIComponent(match[1]);
      }
      const parsed = new URL(url);
      if (parsed.hostname.includes('google.') && parsed.pathname.includes('/imgres')) {
        const imgurl = parsed.searchParams.get('imgurl');
        if (imgurl) return imgurl;
      }
    } catch {
      // ignore invalid URL while typing
    }
    return url;
  };

  const handleChange = (e) => {
    let { name, value } = e.target;
    if ((name === 'image' || name === 'cctvUrl') && value) {
      if (value.includes('imgurl=') || (value.includes('google.') && value.includes('/imgres'))) {
        value = cleanImageUrl(value);
      }
    }
    if (name === 'totalFloors') {
      const num = Math.max(2, Math.min(20, parseInt(value, 10) || 2));
      const generated = buildFloorNames(num).join(', ');
      setFormData((prev) => ({ ...prev, totalFloors: value, floorsText: generated }));
      return;
    }
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleLocationChange = (patch) => {
    setFormData((prev) => ({ ...prev, ...patch }));
  };

  const parsedFloors = formData.isMultiFloor
    ? formData.floorsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    : ['Ground Floor'];
  const effectiveFloors = parsedFloors.length > 0 ? parsedFloors : buildFloorNames(formData.isMultiFloor ? formData.totalFloors : 1);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const payload = {
        name: formData.name.trim(),
        location: {
          address: formData.address.trim(),
          lat: parseFloat(formData.lat) || 0,
          lng: parseFloat(formData.lng) || 0,
        },
        cctvUrl: showCameraOption ? formData.cctvUrl.trim() : '',
        pricePerHour: parseFloat(formData.pricePerHour) || 50,
        image: formData.image.trim(),
        totalFloors: effectiveFloors.length,
        floors: effectiveFloors,
      };

      if (isEdit) {
        await axios.put(`/api/parking/${id}`, payload);
        navigate('/admin');
      } else {
        payload.initialSlots = Math.max(0, parseInt(formData.initialSlots, 10) || 0);
        payload.slotPrefix = (formData.slotPrefix || 'A').trim() || 'A';
        const res = await axios.post('/api/parking', payload);
        navigate(`/admin/parking/${res.data._id}/manage`);
      }
    } catch (err) {
      setError(err.response?.data?.detail || err.response?.data?.message || 'Failed to save parking area');
    } finally {
      setLoading(false);
    }
  };

  const slotCount = Math.max(0, Math.min(100, parseInt(formData.initialSlots, 10) || 0));
  const prefix = (formData.slotPrefix || 'A').trim() || 'A';

  return (
    <div className="parking-form-page">
      <div className="pf-header-strip fade-in">
        <div className="pf-header-inner">
          <button onClick={() => navigate('/admin')} className="pf-back">← Back to Dashboard</button>
          <h1 className="pf-title">{isEdit ? '✏️ Edit Parking Area' : '🏢 Add Parking Area'}</h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '14px', marginTop: '6px' }}>
            Enter your parking details, choose single or multi-floor layout, pin on Google Maps, and create slots.
          </p>
        </div>
      </div>

      <div className="pf-body">
        {error && <div className="alert alert-error">{error}</div>}

        <form onSubmit={handleSubmit} id="parking-form">
          {/* 1. Parking Info */}
          <div className="pf-section fade-in">
            <div className="pf-section-title">🏢 1. Parking Info</div>

            <div className="form-row" style={{ display: 'grid', gridTemplateColumns: '1.6fr 1fr', gap: '16px' }}>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">🅿️ Parking Name</label>
                <input
                  type="text"
                  className="form-input"
                  name="name"
                  id="parking-name"
                  placeholder="e.g., City Center Plaza Parking"
                  value={formData.name}
                  onChange={handleChange}
                  required
                />
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">💳 Fixed Day Rate (₹ / 24 Hours)</label>
                <input
                  type="number"
                  className="form-input"
                  name="pricePerHour"
                  id="parking-price"
                  placeholder="150"
                  value={formData.pricePerHour}
                  onChange={handleChange}
                  required
                  min="1"
                />
                <small style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '6px', display: 'block' }}>
                  Fixed price for a full 24-hour booking (1 day).
                </small>
              </div>
            </div>

            {/* Single Floor vs Multi-Floor Option */}
            <div style={{ marginTop: '20px', paddingTop: '18px', borderTop: '1px solid var(--glass-border)' }}>
              <label className="form-label">🏗️ Parking Structure (Single / Multi-Floor)</label>
              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginBottom: formData.isMultiFloor ? '14px' : '0' }}>
                <button
                  type="button"
                  id="single-floor-btn"
                  className={`branch-pill ${!formData.isMultiFloor ? 'active' : ''}`}
                  onClick={() => setFormData((p) => ({ ...p, isMultiFloor: false }))}
                >
                  🅿️ Single Floor
                </button>
                <button
                  type="button"
                  id="multi-floor-btn"
                  className={`branch-pill ${formData.isMultiFloor ? 'active' : ''}`}
                  onClick={() =>
                    setFormData((p) => ({
                      ...p,
                      isMultiFloor: true,
                      totalFloors: Math.max(2, p.totalFloors || 2),
                      floorsText:
                        p.floorsText && p.floorsText !== 'Ground Floor'
                          ? p.floorsText
                          : buildFloorNames(Math.max(2, p.totalFloors || 2)).join(', '),
                    }))
                  }
                >
                  🏢 Multi-Floor Parking
                </button>
              </div>

              {formData.isMultiFloor && (
                <div className="form-row" style={{ display: 'grid', gridTemplateColumns: '140px 1fr', gap: '14px' }}>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">Floors</label>
                    <input
                      type="number"
                      min="2"
                      max="20"
                      className="form-input"
                      name="totalFloors"
                      id="parking-total-floors"
                      value={formData.totalFloors}
                      onChange={handleChange}
                    />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">Floor Names (comma-separated)</label>
                    <input
                      type="text"
                      className="form-input"
                      name="floorsText"
                      id="parking-floors-text"
                      placeholder="Basement 1, Ground Floor, Floor 1"
                      value={formData.floorsText}
                      onChange={handleChange}
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* 2. Google Maps Location Picker */}
          <div className="pf-section fade-in">
            <div className="pf-section-title">📍 2. Pick Location (Google Maps)</div>
            <LocationPicker
              address={formData.address}
              lat={formData.lat}
              lng={formData.lng}
              onChange={handleLocationChange}
            />
          </div>

          {/* 3. Initial Manual Slots (Create Mode) */}
          {!isEdit && (
            <div className="pf-section fade-in">
              <div className="pf-section-title">⚡ 3. Quick Slot Setup (Manual)</div>
              <div className="form-row" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                <div className="form-group">
                  <label className="form-label">
                    {formData.isMultiFloor ? 'Slots Per Floor' : 'Number of Slots'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    className="form-input"
                    name="initialSlots"
                    id="parking-initial-slots"
                    value={formData.initialSlots}
                    onChange={handleChange}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Slot Label Prefix</label>
                  <input
                    type="text"
                    maxLength="6"
                    className="form-input"
                    name="slotPrefix"
                    id="parking-slot-prefix"
                    placeholder="A"
                    value={formData.slotPrefix}
                    onChange={handleChange}
                  />
                </div>
              </div>
              <div style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
                {slotCount > 0 ? (
                  formData.isMultiFloor ? (
                    <span>
                      ✅ Will create <strong>{slotCount * effectiveFloors.length} slots</strong> across{' '}
                      <strong>{effectiveFloors.length} floors</strong> ({effectiveFloors.join(', ')}):{' '}
                      <span style={{ color: 'var(--emerald-light)', fontWeight: 700 }}>
                        F1-{prefix}1..F1-{prefix}{slotCount}, F2-{prefix}1…
                      </span>
                    </span>
                  ) : (
                    <span>
                      ✅ Will automatically create <strong>{slotCount} slots</strong>:{' '}
                      <span style={{ color: 'var(--emerald-light)', fontWeight: 700 }}>
                        {prefix}1 {slotCount > 1 ? `to ${prefix}${slotCount}` : ''}
                      </span>{' '}
                      (you can add, edit, or toggle anytime).
                    </span>
                  )
                ) : (
                  <span>Set to 0 to add custom slots manually on the next screen.</span>
                )}
              </div>
            </div>
          )}

          {/* 4. Optional Photo & Camera */}
          <div className="pf-section fade-in">
            <div className="pf-section-title">{isEdit ? '🖼️ 3. Cover Photo & Optional Camera' : '🖼️ 4. Cover Photo & Optional Camera'}</div>

            <div className="form-group">
              <label className="form-label">Parking Area Cover Photo URL (optional)</label>
              <input
                type="url"
                className="form-input"
                name="image"
                id="parking-image"
                placeholder="https://example.com/parking.jpg"
                value={formData.image}
                onChange={handleChange}
              />
              {formData.image && (
                <div className="admin-image-preview">
                  <img
                    src={formData.image}
                    alt="Parking Area Preview"
                    onError={(e) => { e.target.style.display = 'none'; }}
                    onLoad={(e) => { e.target.style.display = 'block'; }}
                  />
                </div>
              )}
            </div>

            <div style={{ marginTop: '12px' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '10px', cursor: 'pointer', fontSize: '13px', color: 'var(--text-secondary)' }}>
                <input
                  type="checkbox"
                  checked={showCameraOption}
                  onChange={(e) => setShowCameraOption(e.target.checked)}
                />
                <span>📷 I have a CCTV camera URL for automatic AI detection (optional)</span>
              </label>
            </div>

            {showCameraOption && (
              <div className="form-group" style={{ marginTop: '16px', marginBottom: 0 }}>
                <label className="form-label">CCTV Stream / Image URL</label>
                <input
                  type="url"
                  className="form-input"
                  name="cctvUrl"
                  id="parking-cctv"
                  placeholder="http://127.0.0.1:5000/demo-frame"
                  value={formData.cctvUrl}
                  onChange={handleChange}
                />
                <small style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '8px', display: 'block' }}>
                  Leave unchecked to manage slots manually without a camera.
                </small>
              </div>
            )}
          </div>

          <div className="pf-actions fade-in">
            <button type="button" className="btn btn-outline" onClick={() => navigate('/admin')}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary btn-lg" id="save-parking-btn" disabled={loading}>
              {loading ? 'Saving…' : isEdit ? '💾 Update Parking Area' : '🚀 Create & Manage Slots →'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default ParkingForm;
