# 🅿️ SmartPark — Smart Parking Management System (Python Fullstack)

> **🏆 Selected by KSCST (Karnataka State Council for Science and Technology)**
> A full-stack smart parking platform built with **React 18**, **Python FastAPI**, **Google Maps / Leaflet**, **Razorpay Demo Checkout**, and optional **OpenCV YOLO** AI camera auto-detection.

SmartPark lets drivers discover parking locations, view real-time slot availability, book slots for a fixed 24-hour full day via Razorpay Demo checkout, receive a QR code digital ticket, and navigate via Google Maps — while giving parking owners a simple, camera-free manual slot builder with interactive Google Maps location picking (plus optional background AI camera detection).

---

## ✨ Features

### 🌐 Interactive First Page
- **Top Bar Navigation**: Clean landing view with **Login** and **Register** buttons in the top bar (auth cards open cleanly when clicked).
- **2-Card Portal Overview**: Highlights for **Car Drivers** and **Parking Owners**, plus an interactive quote banner below.

### 👤 Driver (User) Portal
- 🔍 **Search & Browse Parking Areas** — Discover parking lots with live slot availability and fixed 24-hour day rates (`₹X / 24h`).
- 🅿️ **Live Slot Selection** — Interactive slot grid showing Free, Selected, Occupied, and Reserved states.
- 📅 **24-Hour Fixed-Rate Booking** — Reserve slots for a full day (24 hours) with date selection.
- 💳 **Razorpay Demo Checkout** — Interactive Razorpay demo payment flow (UPI, Card, NetBanking, Wallet) plus optional live Razorpay popup.
- 🎫 **Digital Ticket with QR Code** — Downloadable/printable booking receipt with embedded QR code.
- 🗺️ **Navigation Support** — Turn-by-turn directions to the parking location via Google Maps.

### 🛠️ Parking Owner (Admin) Portal
- 🏢 **Simple Parking Area Setup** — Set parking name, fixed 24-hour day rate, and initial manual slots in one form (no camera required).
- 📍 **Google Maps Location Picker** — Interactive Google Maps widget (Map & Satellite views) with click-to-pin, draggable marker, place/Google Maps link search, quick city presets, and **Use Current Location** (GPS + server-side IP fallback).
- 🎛️ **Manual Slot Manager** — Add single slots or batch-generate multiple slots (`A1`–`A10`) in one click, toggle Occupied/Free, free reserved slots, or delete slots.
- 📊 **Booking History & Revenue** — Filter bookings by status and track total revenue per parking area.
- 🤖 **Optional Background AI Detection** — When a `cctvUrl` is configured, FastAPI's background worker scans frames via `python-yolo` every `2.0s` and updates non-reserved slots automatically.

---

## 🛠️ Tech Stack

| Layer | Technology |
|---|---|
| **Frontend** | React 18, Vite 5, React Router DOM v6, Axios |
| **Maps & Location** | Leaflet + Google Maps Tiles (Map & Satellite) + Google Maps Directions |
| **Backend (Primary)** | Python FastAPI + Uvicorn + Async Background AI Worker |
| **AI Microservice (Optional)** | Python Flask + YOLOv5n ONNX + OpenCV DNN + Shadow-Invariant Surface Detection |
| **Database** | MongoDB (Motor Async Driver) with automatic Local JSON Fallback (`server-python/data/smartpark_local_db.json`) |
| **Authentication** | JWT (`python-jose`), `passlib` bcrypt hashing |
| **Payment Gateway** | Razorpay Python SDK + Interactive Razorpay Demo Checkout |
| **QR Code** | `qrcode.react` |
| **Styling** | Vanilla CSS3 (Cyber-Emerald Dark Glassmorphism) |

---

## 🏗️ Project Structure

```text
SmartPark-main/
│
├── src/
│   ├── components/
│   │   ├── auth/                 # LandingPage.jsx (interactive bar, hero, Login/Register modal) & Auth.css
│   │   ├── admin/                # AdminDashboard, ParkingForm, LocationPicker (Google Maps), SlotManager, SlotDrawer, BookingHistory
│   │   ├── user/                 # UserDashboard, ParkingCard, ParkingView, SlotBooking (Razorpay Demo), Ticket, MyBookings
│   │   └── common/               # Navbar, Loader, ProtectedRoute
│   ├── context/                  # AuthContext (JWT session handling)
│   ├── App.jsx                   # Application routes
│   └── main.jsx                  # Entry point
│
├── server-python/                # Main Python FastAPI Server (Port 8000)
│   ├── config/db.py              # Motor Async MongoDB + automatic LocalDatabase fallback
│   ├── config/local_db.py        # Persistent JSON-backed MongoDB-compatible fallback
│   ├── middleware/auth.py        # JWT Auth & Role-based dependencies
│   ├── models/schemas.py         # Pydantic schemas
│   ├── routes/                   # auth_routes, parking_routes, booking_routes, payment_routes, yolo_routes
│   ├── services/background_detector.py  # Background AI CCTV polling worker
│   ├── requirements.txt
│   └── main.py                   # FastAPI entry point & lifespan
│
└── python-yolo/                  # Optional AI Microservice (Port 5000)
    ├── app.py                    # Flask OpenCV DNN YOLOv5n + White-Surface inference
    ├── camera_frame.jpg          # Sample tabletop demo frame (/demo-frame)
    └── requirements.txt
```

---

## 🚀 Quick Start & Commands

### Prerequisites
- Python 3.9+
- Node.js 18+
- MongoDB (optional — falls back automatically to `server-python/data/smartpark_local_db.json` if MongoDB is unreachable)

### 1. Run All Services Together
From the project root (`SmartPark-main`):
```powershell
npm.cmd run start-all
```
*(Use `npm.cmd` in Windows PowerShell if `npm.ps1` script execution is restricted.)*

### 2. Run Each Service Individually (3 Terminals)

**Terminal 1 — Python YOLO AI Service (Port 5000):**
```powershell
python python-yolo/app.py
```

**Terminal 2 — Python FastAPI Backend + Background Worker (Port 8000):**
```powershell
cd server-python
python -m uvicorn main:app --host 0.0.0.0 --port 8000 --reload
```

**Terminal 3 — React Frontend (Port 5173):**
```powershell
npm.cmd run frontend
```

---

## 🔗 Endpoints & Demo Credentials

- **Web App:** http://localhost:5173
- **FastAPI Docs:** http://localhost:8000/docs
- **AI Worker Status:** http://localhost:8000/api/yolo/status
- **YOLO Service Health:** http://localhost:5000/health

**Quick Demo Accounts (available via 1-click buttons on the Login modal):**
- **Parking Owner:** `admin@smartpark.com` / `admin123`
- **Car Driver:** `user@smartpark.com` / `user123`
