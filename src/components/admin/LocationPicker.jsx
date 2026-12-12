import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const QUICK_CITIES = [
  { label: 'Bengaluru', lat: 12.9716, lng: 77.5946, address: 'MG Road, Bengaluru, Karnataka' },
  { label: 'Mumbai', lat: 19.0760, lng: 72.8777, address: 'BKC, Mumbai, Maharashtra' },
  { label: 'Delhi', lat: 28.6139, lng: 77.2090, address: 'Connaught Place, New Delhi' },
  { label: 'Hyderabad', lat: 17.3850, lng: 78.4867, address: 'HITEC City, Hyderabad, Telangana' },
  { label: 'Pune', lat: 18.5204, lng: 73.8567, address: 'Shivajinagar, Pune, Maharashtra' },
];

const createPinIcon = () =>
  L.divIcon({
    className: 'smartpark-map-pin',
    html: `<div style="
      width: 30px; height: 30px; border-radius: 50% 50% 50% 0;
      background: linear-gradient(135deg, #EA4335, #FBBC05);
      transform: rotate(-45deg);
      border: 3px solid #ffffff;
      box-shadow: 0 4px 14px rgba(0,0,0,0.45);
      display: flex; align-items: center; justify-content: center;
    "><div style="width:9px;height:9px;border-radius:50%;background:#ffffff;transform:rotate(45deg);"></div></div>`,
    iconSize: [30, 30],
    iconAnchor: [15, 30],
  });

const parseGoogleMapsCoords = (input) => {
  if (!input) return null;
  // Match @lat,lng or q=lat,lng or plain "lat, lng"
  const atMatch = input.match(/@(-?\d+\.?\d*),(-?\d+\.?\d*)/);
  if (atMatch) return { lat: parseFloat(atMatch[1]), lng: parseFloat(atMatch[2]) };

  const qMatch = input.match(/[?&](?:q|ll)=(-?\d+\.?\d*),(-?\d+\.?\d*)/);
  if (qMatch) return { lat: parseFloat(qMatch[1]), lng: parseFloat(qMatch[2]) };

  const plainMatch = input.trim().match(/^(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)$/);
  if (plainMatch) return { lat: parseFloat(plainMatch[1]), lng: parseFloat(plainMatch[2]) };

  return null;
};

const LocationPicker = ({ address, lat, lng, onChange }) => {
  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);
  const tileLayerRef = useRef(null);

  const [mapType, setMapType] = useState('m'); // 'm' = Google Street, 'y' = Google Satellite Hybrid
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [gettingGps, setGettingGps] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  const numericLat = Number.isFinite(parseFloat(lat)) ? parseFloat(lat) : 12.9716;
  const numericLng = Number.isFinite(parseFloat(lng)) ? parseFloat(lng) : 77.5946;

  // Initialize interactive Google Maps view
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [numericLat, numericLng],
      zoom: 15,
      zoomControl: true,
    });

    const layer = L.tileLayer(
      `https://mt{s}.google.com/vt/lyrs=${mapType}&x={x}&y={y}&z={z}`,
      {
        subdomains: ['0', '1', '2', '3'],
        attribution: 'Map data &copy; Google',
        maxZoom: 20,
      }
    ).addTo(map);

    const marker = L.marker([numericLat, numericLng], {
      draggable: true,
      icon: createPinIcon(),
    }).addTo(map);

    marker.on('dragend', async () => {
      const pos = marker.getLatLng();
      await updateCoordsAndReverseGeocode(pos.lat, pos.lng);
    });

    map.on('click', async (e) => {
      marker.setLatLng(e.latlng);
      await updateCoordsAndReverseGeocode(e.latlng.lat, e.latlng.lng);
    });

    mapRef.current = map;
    markerRef.current = marker;
    tileLayerRef.current = layer;

    setTimeout(() => map.invalidateSize(), 250);

    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
      tileLayerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Switch between Google Street ('m') and Google Satellite Hybrid ('y')
  useEffect(() => {
    if (tileLayerRef.current) {
      tileLayerRef.current.setUrl(
        `https://mt{s}.google.com/vt/lyrs=${mapType}&x={x}&y={y}&z={z}`
      );
    }
  }, [mapType]);

  // Keep pin synced when lat/lng inputs change
  useEffect(() => {
    if (mapRef.current && markerRef.current) {
      const cur = markerRef.current.getLatLng();
      if (Math.abs(cur.lat - numericLat) > 0.0001 || Math.abs(cur.lng - numericLng) > 0.0001) {
        markerRef.current.setLatLng([numericLat, numericLng]);
        mapRef.current.setView([numericLat, numericLng], mapRef.current.getZoom());
      }
    }
  }, [numericLat, numericLng]);

  const movePinTo = (newLat, newLng, zoom = 16) => {
    if (mapRef.current && markerRef.current) {
      markerRef.current.setLatLng([newLat, newLng]);
      mapRef.current.setView([newLat, newLng], zoom);
    }
  };

  const updateCoordsAndReverseGeocode = async (newLat, newLng) => {
    const latStr = Number(newLat).toFixed(6);
    const lngStr = Number(newLng).toFixed(6);
    onChange({ lat: latStr, lng: lngStr });
    setStatusMsg('📍 Google Maps pin updated! Fetching address…');

    try {
      const resp = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latStr}&lon=${lngStr}`
      );
      if (resp.ok) {
        const data = await resp.json();
        if (data?.display_name) {
          onChange({ lat: latStr, lng: lngStr, address: data.display_name });
          setStatusMsg('✅ Location & address updated from Google Maps.');
          return;
        }
      }
      setStatusMsg('✅ Coordinates updated from Google Maps pin.');
    } catch {
      setStatusMsg('✅ Coordinates updated from Google Maps pin.');
    }
  };

  const handleSearch = async () => {
    const q = searchQuery.trim();
    if (!q) return;

    // 1. Check if user pasted a Google Maps link or "lat, lng"
    const parsed = parseGoogleMapsCoords(q);
    if (parsed && !Number.isNaN(parsed.lat) && !Number.isNaN(parsed.lng)) {
      movePinTo(parsed.lat, parsed.lng, 16);
      await updateCoordsAndReverseGeocode(parsed.lat, parsed.lng);
      return;
    }

    // 2. Otherwise search place name
    setSearching(true);
    setStatusMsg('');
    try {
      const resp = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(q)}`
      );
      const results = await resp.json();
      if (Array.isArray(results) && results.length > 0) {
        const hit = results[0];
        const newLat = parseFloat(hit.lat);
        const newLng = parseFloat(hit.lon);
        movePinTo(newLat, newLng, 16);
        onChange({
          lat: newLat.toFixed(6),
          lng: newLng.toFixed(6),
          address: hit.display_name || q,
        });
        setStatusMsg('✅ Found and pinned on Google Maps!');
      } else {
        setStatusMsg('⚠️ Place not found. Click on Google Maps or paste a Google Maps URL.');
      }
    } catch {
      setStatusMsg('⚠️ Search unavailable. Click directly on Google Maps or paste coordinates.');
    } finally {
      setSearching(false);
    }
  };

  const handleUseCurrentLocation = async () => {
    setGettingGps(true);
    setStatusMsg('📡 Detecting your current location…');

    const applyDetectedLocation = async (newLat, newLng, sourceLabel) => {
      movePinTo(newLat, newLng, 16);
      await updateCoordsAndReverseGeocode(newLat, newLng);
      setStatusMsg(`✅ Current location added (${sourceLabel}). Drag pin to fine-tune.`);
      setGettingGps(false);
    };

    const fallbackToIpLocation = async () => {
      try {
        const res = await fetch('/api/parking/current-location', { signal: AbortSignal.timeout(10000) });
        if (res.ok) {
          const data = await res.json();
          if (typeof data.lat === 'number' && typeof data.lng === 'number') {
            await applyDetectedLocation(data.lat, data.lng, data.label || 'Network Location');
            return;
          }
        }
      } catch {
        // ignore
      }
      setStatusMsg('⚠️ Could not detect current location automatically. Click Google Maps or pick a city below.');
      setGettingGps(false);
    };

    let settled = false;
    let guardTimer = null;

    if (navigator.geolocation) {
      guardTimer = setTimeout(() => {
        if (!settled) {
          settled = true;
          fallbackToIpLocation();
        }
      }, 3500);

      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          if (settled) return;
          settled = true;
          clearTimeout(guardTimer);
          await applyDetectedLocation(pos.coords.latitude, pos.coords.longitude, 'GPS');
        },
        async () => {
          if (settled) return;
          settled = true;
          clearTimeout(guardTimer);
          await fallbackToIpLocation();
        },
        { enableHighAccuracy: false, timeout: 3200, maximumAge: 60000 }
      );
    } else {
      await fallbackToIpLocation();
    }
  };

  const selectPreset = (city) => {
    movePinTo(city.lat, city.lng, 14);
    onChange({
      lat: city.lat.toFixed(6),
      lng: city.lng.toFixed(6),
      address: city.address,
    });
    setStatusMsg(`📍 Google Maps centered on ${city.label}. Click to fine-tune pin.`);
  };

  return (
    <div className="location-picker-card">
      {/* Search or Paste Google Maps Link */}
      <div className="lp-search-row">
        <input
          type="text"
          className="form-input"
          placeholder="🔍 Search place or paste Google Maps link (e.g. MG Road Bengaluru)…"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleSearch();
            }
          }}
        />
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={handleSearch}
          disabled={searching || !searchQuery.trim()}
        >
          {searching ? 'Finding…' : '🔍 Find'}
        </button>
        <button
          type="button"
          className="btn btn-outline btn-sm"
          id="use-current-location-btn"
          onClick={handleUseCurrentLocation}
          disabled={gettingGps}
        >
          {gettingGps ? 'Locating…' : '📍 Use Current Location'}
        </button>
      </div>

      {/* Quick Cities + Google Maps View Switch */}
      <div className="lp-presets" style={{ justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <span className="lp-presets-label">Quick Cities:</span>
          {QUICK_CITIES.map((city) => (
            <button
              key={city.label}
              type="button"
              className="lp-preset-chip"
              onClick={() => selectPreset(city)}
            >
              📍 {city.label}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', gap: '6px' }}>
          <button
            type="button"
            className={`lp-preset-chip ${mapType === 'm' ? 'active' : ''}`}
            onClick={() => setMapType('m')}
          >
            🗺️ Map
          </button>
          <button
            type="button"
            className={`lp-preset-chip ${mapType === 'y' ? 'active' : ''}`}
            onClick={() => setMapType('y')}
          >
            🛰️ Satellite
          </button>
        </div>
      </div>

      {/* Interactive Google Map */}
      <div
        ref={mapContainerRef}
        className="lp-map-box"
        id="location-picker-map"
      />
      <div className="lp-map-hint" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
        <span>🖱️ Click anywhere on Google Maps or drag the red pin to set your parking spot.</span>
        <a
          href={`https://www.google.com/maps?q=${numericLat},${numericLng}`}
          target="_blank"
          rel="noreferrer"
          style={{ color: 'var(--emerald-light)', fontWeight: 700, textDecoration: 'none' }}
        >
          🗺️ Open in Google Maps ↗
        </a>
      </div>

      {statusMsg && <div className="lp-status-msg">{statusMsg}</div>}

      {/* Synced Address & Coordinates */}
      <div className="form-group" style={{ marginTop: '14px' }}>
        <label className="form-label">📍 Full Address</label>
        <input
          type="text"
          className="form-input"
          id="parking-address"
          placeholder="Full address of parking area"
          value={address}
          onChange={(e) => onChange({ address: e.target.value })}
          required
        />
      </div>

      <div className="form-row" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label className="form-label">🌐 Latitude</label>
          <input
            type="number"
            step="any"
            className="form-input"
            id="parking-lat"
            value={lat}
            onChange={(e) => onChange({ lat: e.target.value })}
            required
          />
        </div>
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label className="form-label">🌐 Longitude</label>
          <input
            type="number"
            step="any"
            className="form-input"
            id="parking-lng"
            value={lng}
            onChange={(e) => onChange({ lng: e.target.value })}
            required
          />
        </div>
      </div>
    </div>
  );
};

export default LocationPicker;
