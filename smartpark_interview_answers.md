# 🅿️ SmartPark — Technical & Interview Q&A Guide

> Grounded directly in the current SmartPark codebase (`src/`, `server-python/`, and `python-yolo/`).

---

## 1. System Architecture — How Does SmartPark Work?

SmartPark is a full-stack smart parking web application with **Parking Owner (Admin)** and **Car Driver (User)** portals:
- **Frontend (`src/`)**: React 18 SPA built with Vite, React Router v6, Axios, Leaflet + Google Maps tiles, and `qrcode.react`.
- **Main Backend (`server-python/`)**: Python FastAPI + Uvicorn providing REST APIs (`/api/auth`, `/api/parking`, `/api/booking`, `/api/payment`, `/api/yolo`) plus an async background AI detection loop (`services/background_detector.py`).
- **AI Microservice (`python-yolo/`)**: Lightweight Flask service running YOLOv5n ONNX via OpenCV DNN (`cv2.dnn.readNetFromONNX`) and shadow-invariant LAB/HSV white-surface detection.
- **Database (`server-python/config/`)**: Motor async MongoDB driver with an automatic persistent JSON fallback (`LocalDatabase` in `config/local_db.py`) if MongoDB is unreachable.

---

## 2. How Does the Owner Add Locations & Parking Slots Without a Camera?

1. **Google Maps Location Picker (`src/components/admin/LocationPicker.jsx`)**:
   - Displays Google Maps Street (`lyrs=m`) and Satellite (`lyrs=y`) tiles inside Leaflet.
   - Owners can click/drag the pin, search addresses, paste Google Maps URLs, pick quick city presets, or click **Use Current Location** (which tries browser GPS with a `3.5s` timeout guard and falls back to `GET /api/parking/current-location`).
2. **Manual Slot Setup (`ParkingForm.jsx` & `SlotManager.jsx`)**:
   - Owners set a **fixed 24-hour day rate** and optional initial slot count (e.g., `6` slots `A1`–`A6`).
   - Inside `SlotManager.jsx`, owners can add single slots, bulk-generate multiple slots in one click, toggle `empty`/`occupied`, free `reserved` slots, or delete slots — with zero camera required.

---

## 3. How Does Real-Time Slot Status & Optional AI Detection Work?

- **Frontend Polling**: `ParkingView.jsx` and `SlotManager.jsx` poll `GET /api/parking/{id}` every `2.5` seconds so slot updates appear live.
- **Background AI Worker (`server-python/services/background_detector.py`)**:
  - When a parking area has a `cctvUrl`, `start_background_detector()` scans it every `2.0` seconds via `POST http://127.0.0.1:5000/detect`.
  - Applies `CONFIRM_SCANS = 2` temporal smoothing to avoid 1-frame flicker and never overwrites `reserved` slots.
- **Computer Vision (`python-yolo/app.py`)**:
  - `run_yolo()` runs vectorized YOLOv5n ONNX inference + OpenCV `NMSBoxes`.
  - `evaluate_slots()` checks polygon overlap ratios and point-in-polygon (`cv2.pointPolygonTest`).
  - `check_white_surface_occupancy()` erodes slot borders and compares LAB lightness & chroma against the local neighborhood so soft shadows do not trigger false positives, while automatically skipping dark asphalt lots.

---

## 4. How Does the Razorpay Demo Booking & QR Ticket Flow Work?

1. Driver selects an empty slot in `ParkingView.jsx` and picks a booking date in `SlotBooking.jsx`.
2. `SlotBooking.jsx` calls `POST /api/payment/create-order` (with a local demo order fallback if offline) and opens the **Razorpay Demo Checkout** modal (`UPI`, `Test Card`, `NetBanking`, `Wallet`, plus optional live Razorpay popup).
3. On confirmation, `POST /api/booking` verifies no active conflict exists for that slot and date, saves the booking in `db.bookings`, and marks the slot `reserved`.
4. `Ticket.jsx` renders a printable access pass with an SVG QR code (`QRCodeSVG`) containing the booking ID, slot number, parking area, date, and payment ID.

---

## 5. How Are Authentication & Routes Protected?

- Passwords are hashed with `passlib` (`bcrypt`) in `server-python/middleware/auth.py`.
- Login/Register return a signed HS256 JWT (`30`-day expiry) stored in `localStorage` and attached via Axios `Authorization: Bearer <token>`.
- FastAPI dependencies `get_current_user` and `admin_only` enforce authentication and role authorization; React `ProtectedRoute.jsx` guards frontend routes.
