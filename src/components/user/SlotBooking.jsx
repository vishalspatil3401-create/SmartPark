import { useState } from 'react';
import axios from 'axios';
import { useAuth } from '../../context/AuthContext';
import Ticket from './Ticket';
import './User.css';

const DEMO_METHODS = [
  { id: 'upi', icon: '📱', label: 'UPI (Razorpay Demo)', detail: 'success@razorpay' },
  { id: 'card', icon: '💳', label: 'Test Card', detail: '4111 •••• •••• 1111' },
  { id: 'netbanking', icon: '🏦', label: 'NetBanking', detail: 'SBI / HDFC Demo Bank' },
  { id: 'wallet', icon: '👛', label: 'Wallet', detail: 'Paytm / PhonePe Demo' },
];

const SlotBooking = ({ slot, parkingArea, onClose, onComplete }) => {
  const { user } = useAuth();
  const today = new Date().toISOString().split('T')[0];

  const [bookingDate, setBookingDate] = useState(today);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [booking, setBooking] = useState(null);
  const [showTicket, setShowTicket] = useState(false);
  const [step, setStep] = useState('date'); // 'date' | 'razorpay_demo' | 'success'
  const [selectedMethod, setSelectedMethod] = useState('upi');
  const [demoOrder, setDemoOrder] = useState(null);

  const completeBooking = async (payId, ordId) => {
    try {
      const bookingRes = await axios.post('/api/booking', {
        parkingAreaId: parkingArea._id,
        slotId: slot._id,
        bookingDate,
        paymentId: payId,
        orderId: ordId,
        amount: parkingArea.pricePerHour,
      });
      setBooking(bookingRes.data);
      setStep('success');
    } catch (err) {
      const msg = err.response?.data?.detail || err.response?.data?.message || 'Booking creation failed.';
      setError(typeof msg === 'string' ? msg : JSON.stringify(msg));
    } finally {
      setLoading(false);
    }
  };

  // Step 1 -> Open Razorpay Demo Checkout
  const openRazorpayDemoCheckout = async () => {
    if (!bookingDate) {
      setError('Please select a booking date');
      return;
    }
    setLoading(true);
    setError('');
    const slotIdStr = String(slot?._id || 'slot');
    const safeReceipt = `rcpt_${Date.now()}_${slotIdStr.slice(-6)}`;

    try {
      const orderRes = await axios.post('/api/payment/create-order', {
        amount: parkingArea.pricePerHour,
        receipt: safeReceipt,
      });
      setDemoOrder(orderRes.data);
    } catch {
      setDemoOrder({
        id: `order_demo_${Date.now()}`,
        amount: Math.round((parkingArea.pricePerHour || 50) * 100),
        currency: 'INR',
        receipt: safeReceipt,
      });
    } finally {
      setLoading(false);
      setStep('razorpay_demo');
    }
  };

  // Instant Razorpay Demo Payment Confirmation
  const handleConfirmDemoPay = async () => {
    setLoading(true);
    setError('');
    const ordId = demoOrder?.id || `order_demo_${Date.now()}`;
    const payId = `pay_rzp_demo_${Date.now()}`;
    setTimeout(() => {
      completeBooking(payId, ordId);
    }, 650);
  };

  // Optional: Launch official Razorpay Standard Checkout modal (if online & test keys active)
  const handleOfficialRazorpayModal = async () => {
    if (!window.Razorpay) {
      setError('Razorpay SDK not loaded (offline). Use Razorpay Demo Pay below.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const keyRes = await axios.get('/api/payment/key');
      const ordId = demoOrder?.id;
      if (!ordId || ordId.startsWith('order_demo_')) {
        setError('Live Razorpay order unavailable offline. Use Instant Demo Pay below.');
        setLoading(false);
        return;
      }
      const options = {
        key: keyRes.data.key,
        amount: demoOrder.amount,
        currency: demoOrder.currency || 'INR',
        name: 'SmartPark',
        description: `Slot ${slot.slotNumber} — ${parkingArea.name}`,
        order_id: ordId,
        handler: async (response) => {
          try {
            await axios.post('/api/payment/verify', {
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
            });
          } catch {
            // proceed in demo mode
          }
          await completeBooking(response.razorpay_payment_id, response.razorpay_order_id);
        },
        prefill: {
          name: user?.name || 'Demo Driver',
          email: user?.email || 'driver@smartpark.com',
          contact: user?.phone || '9999999999',
        },
        theme: { color: '#10B981' },
        modal: { ondismiss: () => setLoading(false) },
      };
      const rzp = new window.Razorpay(options);
      rzp.on('payment.failed', (resp) => {
        setError('Payment failed: ' + (resp.error?.description || 'Transaction declined'));
        setLoading(false);
      });
      rzp.open();
    } catch {
      setError('Could not launch live Razorpay modal. Use Instant Demo Pay below.');
      setLoading(false);
    }
  };

  if (showTicket && booking) {
    return (
      <Ticket
        booking={booking}
        parkingArea={parkingArea}
        slot={slot}
        onClose={() => {
          setShowTicket(false);
          onComplete();
        }}
      />
    );
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content booking-modal" onClick={(e) => e.stopPropagation()}>
        {step === 'success' ? (
          <div className="booking-success fade-in">
            <div className="success-icon">🎉</div>
            <h2>Payment &amp; Booking Confirmed!</h2>
            <p>Your slot has been reserved and your QR pass is ready.</p>

            <div className="booking-summary glass-card">
              <div className="summary-row">
                <span>🏢 Parking Area</span>
                <strong>{parkingArea.name}</strong>
              </div>
              <div className="summary-row">
                <span>🏬 Branch</span>
                <strong>{parkingArea.branch || 'Main Branch'}</strong>
              </div>
              <div className="summary-row">
                <span>🅿️ Slot &amp; Floor</span>
                <strong>{slot.slotNumber} ({slot.floor || 'Ground Floor'})</strong>
              </div>
              <div className="summary-row">
                <span>📅 Booking Date</span>
                <strong>{new Date(bookingDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' })}</strong>
              </div>
              <div className="summary-row">
                <span>💳 Payment ID</span>
                <strong style={{ fontFamily: 'var(--font-mono)', fontSize: '12px' }}>{booking?.paymentId}</strong>
              </div>
              <div className="summary-row">
                <span>💰 Amount Paid</span>
                <strong className="amount-green">₹{parkingArea.pricePerHour}</strong>
              </div>
            </div>

            <div className="success-actions">
              <button onClick={() => setShowTicket(true)} className="btn btn-primary btn-lg" id="view-ticket-btn">
                🎫 View QR Ticket
              </button>
              <button onClick={onComplete} className="btn btn-outline">
                Done
              </button>
            </div>
          </div>
        ) : step === 'razorpay_demo' ? (
          <div className="fade-in">
            <div className="modal-header">
              <h2>💳 Razorpay Demo Checkout</h2>
              <button onClick={onClose} className="modal-close">✕</button>
            </div>

            {error && <div className="alert alert-error">{error}</div>}

            <div className="rzp-demo-banner">
              <div>
                <div className="rzp-brand">Razorpay · Test Demo Gateway</div>
                <div className="rzp-order-id">Order: {demoOrder?.id}</div>
              </div>
              <div className="rzp-amount">₹{parkingArea.pricePerHour}</div>
            </div>

            <div className="rzp-methods-list">
              {DEMO_METHODS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className={`rzp-method-item ${selectedMethod === m.id ? 'active' : ''}`}
                  onClick={() => setSelectedMethod(m.id)}
                >
                  <span className="rzp-method-icon">{m.icon}</span>
                  <div style={{ textAlign: 'left', flex: 1 }}>
                    <div className="rzp-method-label">{m.label}</div>
                    <div className="rzp-method-detail">{m.detail}</div>
                  </div>
                  <span className="rzp-radio">{selectedMethod === m.id ? '●' : '○'}</span>
                </button>
              ))}
            </div>

            <button
              onClick={handleConfirmDemoPay}
              className="btn btn-primary btn-lg booking-pay-btn"
              id="confirm-demo-pay-btn"
              disabled={loading}
            >
              {loading ? (
                <span className="btn-loading">
                  <span className="btn-spinner"></span>
                  Processing Demo Payment…
                </span>
              ) : (
                `⚡ Pay ₹${parkingArea.pricePerHour} (Razorpay Demo)`
              )}
            </button>

            <div style={{ display: 'flex', gap: '10px', marginTop: '10px' }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ flex: 1 }}
                onClick={() => setStep('date')}
                disabled={loading}
              >
                ← Back
              </button>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                style={{ flex: 1 }}
                onClick={handleOfficialRazorpayModal}
                disabled={loading}
              >
                🔗 Try Live Razorpay Popup
              </button>
            </div>

            <p className="payment-note">
              🧪 Safe Demo Mode — No real money is charged. Confirms booking &amp; generates QR ticket.
            </p>
          </div>
        ) : (
          <>
            <div className="modal-header">
              <h2>🅿️ Book Slot {slot.slotNumber}</h2>
              <button onClick={onClose} className="modal-close">✕</button>
            </div>

            {error && <div className="alert alert-error">{error}</div>}

            <div className="booking-details">
              <div className="bd-card glass-card">
                <div className="bd-row">
                  <span className="bd-label">🏢 Parking Area</span>
                  <span className="bd-value">{parkingArea.name}</span>
                </div>
                <div className="bd-row">
                  <span className="bd-label">🏬 Branch</span>
                  <span className="bd-value">{parkingArea.branch || 'Main Branch'}</span>
                </div>
                <div className="bd-row">
                  <span className="bd-label">📍 Location</span>
                  <span className="bd-value" style={{ textAlign: 'right', maxWidth: '60%' }}>{parkingArea.location?.address}</span>
                </div>
                <div className="bd-row">
                  <span className="bd-label">🅿️ Slot &amp; Floor</span>
                  <span className="bd-value highlight">{slot.slotNumber} · {slot.floor || 'Ground Floor'}</span>
                </div>
                <div className="bd-row">
                  <span className="bd-label">💰 Fixed Full-Day Fee (24 Hours)</span>
                  <span className="bd-value price">₹{parkingArea.pricePerHour}</span>
                </div>
              </div>

              <div className="form-group">
                <label className="form-label">📅 Select Booking Date</label>
                <input
                  type="date"
                  className="form-input"
                  id="booking-date"
                  value={bookingDate}
                  onChange={(e) => setBookingDate(e.target.value)}
                  min={today}
                  required
                />
              </div>

              <button
                onClick={openRazorpayDemoCheckout}
                className="btn btn-primary btn-lg booking-pay-btn"
                id="pay-now-btn"
                disabled={loading || !bookingDate}
              >
                {loading ? (
                  <span className="btn-loading">
                    <span className="btn-spinner"></span>
                    Preparing Checkout…
                  </span>
                ) : (
                  <>💳 Pay ₹{parkingArea.pricePerHour} via Razorpay Demo →</>
                )}
              </button>

              <p className="payment-note">
                🔒 Secured by Razorpay Demo Checkout. Instant booking &amp; QR ticket.
              </p>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default SlotBooking;
