# SmartPark — Technical Project Analysis & Architecture Guide

This document provides a technical breakdown of **SmartPark**, covering its frontend, FastAPI backend, Google Maps location picking, manual slot management, Razorpay demo checkout, and optional OpenCV YOLO background detection microservice.

---

## 1. Project Overview

**SmartPark** connects **Parking Owners (Admins)** and **Car Drivers (Users)** with a streamlined workflow:

1. **Interactive Landing & Role-Based Auth**: Visitors land on an interactive overview page (`LandingPage.jsx`) with **Login** and **Register** controls in the top bar and an interactive quote banner.
2. **Owner Setup Without Camera Hardware**: Owners create parking areas with a **fixed 24-hour day rate**, pin locations using **Google Maps** (`LocationPicker.jsx`), and add or bulk-generate slots manually in `SlotManager.jsx`.
3. **Driver Discovery & 24-Hour Reservation**: Drivers browse available parking areas, select an empty slot, pay via **Razorpay Demo Checkout** (`SlotBooking.jsx`), and receive a printable **QR code digital ticket** (`Ticket.jsx`).
4. **Optional Background Computer Vision**: If an owner configures a `cctvUrl`, FastAPI's `background_detector.py` polls the `python-yolo` service every 2 seconds and updates non-reserved slot statuses automatically.

---

## 2. System Architecture

```mermaid
graph TB
    subgraph Client["Frontend SPA (React 18 + Vite)"]
        Landing[LandingPage + Topbar Login/Register]
        AdminUI[AdminDashboard, ParkingForm, LocationPicker, SlotManager]
        UserUI[UserDashboard, ParkingView, SlotBooking, Ticket]
    end

    subgraph Backend["Python Backend Services"]
        subgraph MainAPI["FastAPI Main Server (Port 8000)"]
            Routers[Auth, Parking, Booking, Payment, YOLO Routers]
            Worker[Async Background AI Detector]
            DBLayer[Motor Async Driver / LocalDatabase Fallback]
        end

        subgraph YOLOStack["YOLO AI Microservice (Port 5000)"]
            FlaskApp[Flask + OpenCV DNN YOLOv5n ONNX]
            WhiteSurf[Shadow-Invariant LAB Surface Detector]
        end
    end

    subgraph Storage["Persistence"]
        DB[(MongoDB or smartpark_local_db.json)]
    end

    Client -->|REST API / JWT| Routers
    Routers --> DBLayer
    Worker -->|Every 2s for CCTV areas| FlaskApp
    Worker --> DBLayer
    FlaskApp --> WhiteSurf
    DBLayer --> DB
```

---

## 3. Core Implementations

### A. Interactive Google Maps Location Picker (`src/components/admin/LocationPicker.jsx`)
- Renders Google Maps Street (`lyrs=m`) and Satellite Hybrid (`lyrs=y`) tile layers inside Leaflet (`leaflet`).
- Supports click-to-pin, draggable pin, place search / Google Maps URL coordinate parsing, quick city presets, and **Use Current Location** (`navigator.geolocation` with a `3.5s` guard timer falling back to `GET /api/parking/current-location`).

### B. Fixed 24-Hour Pricing & Manual Slot Builder
- `ParkingForm.jsx` lets owners set a fixed **24-hour day rate** and optionally auto-generate `N` initial slots (e.g., `A1`–`A6`).
- `SlotManager.jsx` provides single-slot addition, multi-slot batch generation, 1-click **Occupied / Mark Free**, **Free Slot** (for reserved bays), and slot deletion (`DELETE /api/parking/{id}/slots/{slot_id}`).

### C. Razorpay Demo Checkout (`src/components/user/SlotBooking.jsx` & `server-python/routes/payment_routes.py`)
- Calls `POST /api/payment/create-order` (falling back gracefully to a demo order ID when offline).
- Presents an interactive **Razorpay Demo Checkout** step with UPI, Test Card, NetBanking, and Wallet options, plus an optional **Try Live Razorpay Popup** button (`window.Razorpay`).
- Confirms booking via `POST /api/booking`, marks the slot `reserved`, and generates a QR code pass in `Ticket.jsx`.

### D. Background AI Worker & Computer Vision (`server-python/services/background_detector.py` & `python-yolo/app.py`)
- **Background Worker**: `start_background_detector()` runs during FastAPI `lifespan`, scans areas with a non-empty `cctvUrl`, applies temporal smoothing (`CONFIRM_SCANS = 2`) to prevent flicker, and never overwrites `reserved` slots.
- **Vision Engine**: Vectorized YOLOv5n ONNX detection (`run_yolo`), polygon overlap matching (`evaluate_slots`), and shadow-invariant LAB/HSV surface detection (`check_white_surface_occupancy`) with automatic skipping on dark asphalt surfaces.

### E. Database Resilience (`server-python/config/db.py` & `local_db.py`)
- Attempts Motor async connection to `MONGODB_URI` on startup (`ping_db`).
- If MongoDB is unreachable, automatically activates `LocalDatabase` (`server-python/data/smartpark_local_db.json`) so all auth, parking, slot, and booking features continue working seamlessly.

---

## 4. Verification & Build Commands

```powershell
# Lint frontend
npm.cmd run lint

# Build frontend production bundle
npm.cmd run build

# Start all 3 services
npm.cmd run start-all
```
