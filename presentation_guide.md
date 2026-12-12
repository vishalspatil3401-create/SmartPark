# SmartPark — Demo & Presentation Guide

This guide outlines a clean 5-minute walkthrough for demonstrating **SmartPark** (React 18 + Python FastAPI + Google Maps + Razorpay Demo + optional OpenCV YOLO).

---

## Part 1: Demo Timeline (5 Minutes)

1. **First Page & Interactive Auth (45 sec)**: Show the clean landing page, top bar (`Login` / `Register`), two role cards, and clickable quote banner.
2. **Parking Owner Setup (1.5 min)**: Log in as Owner, create a parking area with a **fixed 24-hour rate**, pick a location on **Google Maps** (or click **Use Current Location**), and manage manual slots.
3. **Car Driver Booking & Razorpay Demo (1.5 min)**: Log in as Driver, pick an empty slot, complete **Razorpay Demo Checkout**, and display/print the **QR Code Ticket**.
4. **Architecture & Optional AI Code Highlight (1.15 min)**: Briefly show `server-python/services/background_detector.py`, `python-yolo/app.py`, and `LocationPicker.jsx`.

---

## Part 2: Live Walkthrough Script

### Step 1: Interactive First Page
- Open `http://localhost:5173`.
- Point out that the Login/Register modal stays hidden until **Login** or **Register** is clicked in the top bar, keeping the first impression focused on **For Car Drivers**, **For Parking Owners**, and the interactive quote banner below.

### Step 2: Parking Owner Flow (No Camera Needed)
- Click **Login** → **Demo Parking Owner** → **Sign In**.
- Click **+ Add Parking Area**:
  - Enter a Parking Name and a **Fixed Day Rate (₹ / 24 Hours)**.
  - Use the **Google Maps** card (`Map` / `Satellite` views, click-to-pin, search, or **Use Current Location**).
  - Set Quick Slot Setup (e.g., `6` slots with prefix `A`) and click **Create & Manage Slots**.
- Inside **Slot Manager**, demonstrate adding a single slot, bulk-generating slots, toggling `Occupied` / `Mark Free`, and deleting a slot.

### Step 3: Car Driver Flow & Razorpay Demo
- Sign out and click **Login** → **Demo Car Driver** → **Sign In**.
- Open a parking area, select an available green slot, choose a booking date, and click **Pay via Razorpay Demo**.
- Select a demo method (UPI / Card / NetBanking / Wallet) and click **Pay (Razorpay Demo)** to confirm the booking and open the **QR Code Ticket**.

### Step 4: Optional AI Camera Detection
- Mention that if an owner enables the optional CCTV URL field (`http://127.0.0.1:5000/demo-frame`), FastAPI's `background_detector.py` automatically scans frames via `python-yolo/app.py` (YOLOv5n ONNX + shadow-invariant surface detection).

---

## Part 3: Pre-Demo Launch Checklist

```powershell
cd c:\Users\Lenovo\Downloads\SmartPark-main\SmartPark-main
npm.cmd run start-all
```
- **Frontend:** `http://localhost:5173`
- **FastAPI Docs:** `http://localhost:8000/docs`
- **YOLO Health:** `http://localhost:5000/health`
