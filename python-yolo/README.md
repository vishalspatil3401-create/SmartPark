# SmartPark — Python YOLO Inference Service

Lightweight Flask microservice for vehicle detection in CCTV frames.
Uses **YOLOv5n ONNX + OpenCV DNN** — no PyTorch, no ONNX Runtime needed.
Works on any CPU including older Intel chips (e.g. i5-5300U, Broadwell 2014).

## Prerequisites

- Python 3.9 or higher

## Setup

```bash
# Navigate to this directory
cd python-yolo

# Create a virtual environment (optional)
python -m venv venv
venv\Scripts\activate

# Install dependencies (OpenCV, Flask, NumPy)
pip install -r requirements.txt
```

## Running the Service

```bash
python app.py
```

On first run, `yolov5n.onnx` (~7 MB) is **automatically downloaded** from the YOLOv5 v7.0 release.

You should see:

```
Downloading yolov5n.onnx (~7 MB) from GitHub...
Download complete.
Loading YOLOv5n ONNX model via OpenCV DNN...
OpenCV DNN session ready.
 * Running on http://127.0.0.1:5000
```

## Running the Full Stack

Start all three services simultaneously from the project root:

```bash
npm run start-all
```

| Service | Port | Endpoint / Command |
|---|---|---|
| **Vite + React Frontend** | `5173` | `http://localhost:5173` |
| **Python FastAPI Backend** | `8000` | `http://localhost:8000/docs` |
| **Python YOLO Service** | `5000` | `http://localhost:5000/health` |

## API Endpoints

### `GET /health`
```json
{ "status": "ok", "model": "YOLOv5n-ONNX", "runtime": "OpenCV-DNN" }
```

### `GET /demo-frame`
Serves the local sample `camera_frame.jpg` image for offline testing and demos.

### `POST /detect`
**Request:** `{ "url": "<cctv_stream_or_image_url>", "slots": [...] }`

**Response:**
```json
{
  "detections": [
    { "class": "car", "confidence": 0.87, "bbox": [x1, y1, x2, y2] }
  ],
  "slot_results": [
    { "slotNumber": "S1", "occupied": false, "source": "none", "confidence": 0.0, "detectedClass": null }
  ],
  "img_width": 1280,
  "img_height": 720,
  "count": 1
}
```

## Detected Vehicle & Test Classes

| Class | COCO ID |
|---|---|
| bicycle | 1 |
| car | 2 |
| motorcycle | 3 |
| bus | 5 |
| truck | 7 |
| bottle / cup / mouse / remote / cell phone | 39, 41, 64, 65, 67 |
