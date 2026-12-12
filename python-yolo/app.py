"""
SmartPark - Python YOLO Inference Service
Uses YOLOv5n ONNX + OpenCV DNN - no PyTorch, no ONNX Runtime needed.
Works on all CPUs including older Intel chips (e.g. i5-5300U etc).
"""

from flask import Flask, request, jsonify, send_file
from flask_cors import CORS
import requests as req_lib
import base64
import os
from io import BytesIO
from PIL import Image
import numpy as np
import cv2

app = Flask(__name__)
CORS(app)

# ---------------------------------------------------------------------------
# Model setup - YOLOv5n ONNX (directly available in YOLOv5 v7.0 releases)
# ---------------------------------------------------------------------------
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
MODEL_PATH = os.path.join(BASE_DIR, "yolov5n.onnx")
DEMO_FRAME_PATH = os.path.join(BASE_DIR, "camera_frame.jpg")
MODEL_W, MODEL_H = 640, 640
MODEL_URL = "https://github.com/ultralytics/yolov5/releases/download/v7.0/yolov5n.onnx"


def download_model():
    if os.path.exists(MODEL_PATH):
        print(f"Model already present: {MODEL_PATH}")
        return
    print("Downloading yolov5n.onnx (~7 MB) from GitHub...")
    r = req_lib.get(MODEL_URL, stream=True, timeout=60)
    r.raise_for_status()
    downloaded = 0
    with open(MODEL_PATH, "wb") as f:
        for chunk in r.iter_content(chunk_size=8192):
            f.write(chunk)
            downloaded += len(chunk)
    print(f"Download complete ({downloaded // 1024} KB).")


download_model()

print("Loading YOLOv5n ONNX model via OpenCV DNN...")
net = cv2.dnn.readNetFromONNX(MODEL_PATH)
net.setPreferableBackend(cv2.dnn.DNN_BACKEND_OPENCV)
net.setPreferableTarget(cv2.dnn.DNN_TARGET_CPU)
print("OpenCV DNN session ready.")

# COCO class IDs for vehicles + small movable test objects
VEHICLE_CLASSES = {
    1: "bicycle",
    2: "car",
    3: "motorcycle",
    5: "bus",
    7: "truck",
    39: "bottle",
    41: "cup",
    64: "mouse",
    65: "remote",
    67: "cell phone",
}
VALID_CLASS_IDS = np.array(list(VEHICLE_CLASSES.keys()), dtype=np.int64)
CONFIDENCE_THRESHOLD = 0.25
IOU_THRESHOLD = 0.45


# ---------------------------------------------------------------------------
# Preprocessing - letterbox (mirrors SlotDrawer canvas scaling)
# ---------------------------------------------------------------------------
def letterbox(img_np, new_w=640, new_h=640):
    """Resize with grey padding preserving aspect ratio."""
    ih, iw = img_np.shape[:2]
    scale = min(new_w / iw, new_h / ih)
    nw, nh = int(iw * scale), int(ih * scale)
    resized = cv2.resize(img_np, (nw, nh))
    canvas = np.full((new_h, new_w, 3), 114, dtype=np.uint8)
    pad_x = (new_w - nw) // 2
    pad_y = (new_h - nh) // 2
    canvas[pad_y:pad_y + nh, pad_x:pad_x + nw] = resized
    return canvas, scale, pad_x, pad_y


# ---------------------------------------------------------------------------
# Inference + NMS (vectorized)
# ---------------------------------------------------------------------------
def run_yolo(img_np):
    """
    Run YOLOv5n inference.
    YOLOv5 ONNX output: [1, 25200, 85]
      85 = cx, cy, w, h, objectness, 80 class scores
    Returns list of {class, confidence, bbox:[x1,y1,x2,y2]} in original pixel coords.
    """
    ih, iw = img_np.shape[:2]
    lb, scale, pad_x, pad_y = letterbox(img_np, MODEL_W, MODEL_H)

    blob = cv2.dnn.blobFromImage(
        lb, 1.0 / 255.0, (MODEL_W, MODEL_H), swapRB=True, crop=False
    )
    net.setInput(blob)
    output = net.forward()  # [1, 25200, 85]
    preds = output[0]       # [25200, 85]

    obj_mask = preds[:, 4] >= CONFIDENCE_THRESHOLD
    filtered = preds[obj_mask]
    if len(filtered) == 0:
        return []

    class_scores = filtered[:, 5:]
    cls_ids = np.argmax(class_scores, axis=1)
    class_confs = class_scores[np.arange(len(filtered)), cls_ids]
    final_confs = filtered[:, 4] * class_confs

    valid_mask = (final_confs >= CONFIDENCE_THRESHOLD) & np.isin(cls_ids, VALID_CLASS_IDS)
    filtered = filtered[valid_mask]
    cls_ids = cls_ids[valid_mask]
    final_confs = final_confs[valid_mask]

    if len(filtered) == 0:
        return []

    cx = (filtered[:, 0] - pad_x) / scale
    cy = (filtered[:, 1] - pad_y) / scale
    w = filtered[:, 2] / scale
    h = filtered[:, 3] / scale
    x1 = np.maximum(0.0, cx - w / 2.0)
    y1 = np.maximum(0.0, cy - h / 2.0)

    boxes_xywh = np.stack([x1, y1, w, h], axis=1).tolist()
    confidences = final_confs.astype(float).tolist()

    indices = cv2.dnn.NMSBoxes(
        boxes_xywh, confidences, CONFIDENCE_THRESHOLD, IOU_THRESHOLD
    )
    if len(indices) == 0:
        return []

    detections = []
    flat = indices.flatten() if hasattr(indices, "flatten") else indices
    for i in flat:
        bx, by, bw, bh = boxes_xywh[i]
        x2 = min(float(iw), bx + bw)
        y2 = min(float(ih), by + bh)
        detections.append({
            "class": VEHICLE_CLASSES[int(cls_ids[i])],
            "confidence": round(float(confidences[i]), 3),
            "bbox": [
                round(float(bx), 1),
                round(float(by), 1),
                round(float(x2), 1),
                round(float(y2), 1),
            ],
        })
    return detections


# ---------------------------------------------------------------------------
# Frame fetching (HTTP JPEG, MJPEG stream, RTSP, local file)
# ---------------------------------------------------------------------------
def fetch_frame(url: str) -> Image.Image:
    """Fetch a single RGB frame from HTTP JPEG, MJPEG stream, RTSP, or local path."""
    url = url.strip()

    # Local image/video file path
    if os.path.isfile(url):
        if url.lower().endswith((".mp4", ".avi", ".mkv", ".mov")):
            cap = cv2.VideoCapture(url)
            ok, frame = cap.read()
            cap.release()
            if not ok or frame is None:
                raise RuntimeError("Could not read frame from video file")
            return Image.fromarray(cv2.cvtColor(frame, cv2.COLOR_BGR2RGB))
        return Image.open(url).convert("RGB")

    # RTSP / camera stream via OpenCV
    if url.lower().startswith("rtsp://"):
        cap = cv2.VideoCapture(url)
        ok, frame = cap.read()
        cap.release()
        if not ok or frame is None:
            raise RuntimeError("Could not capture frame from RTSP stream")
        return Image.fromarray(cv2.cvtColor(frame, cv2.COLOR_BGR2RGB))

    response = req_lib.get(url, stream=True, timeout=8)
    response.raise_for_status()
    content_type = response.headers.get("content-type", "").lower()

    if "multipart" in content_type:
        buffer = b""
        try:
            for chunk in response.iter_content(chunk_size=8192):
                if not chunk:
                    continue
                buffer += chunk
                start = buffer.find(b"\xff\xd8")
                if start != -1:
                    end = buffer.find(b"\xff\xd9", start + 2)
                    if end != -1:
                        frame_bytes = buffer[start:end + 2]
                        return Image.open(BytesIO(frame_bytes)).convert("RGB")
                    if start > 0:
                        buffer = buffer[start:]
                if len(buffer) > 4 * 1024 * 1024:
                    buffer = buffer[-512 * 1024:]
        finally:
            response.close()
        raise RuntimeError("Could not extract JPEG frame from MJPEG stream")

    content = response.content
    response.close()
    return Image.open(BytesIO(content)).convert("RGB")


# ---------------------------------------------------------------------------
# Coordinate helpers
# ---------------------------------------------------------------------------
def scale_slot_polygon(coords, img_w, img_h):
    """Convert 800px canvas coordinates to integer image pixel polygon."""
    factor = img_w / 800.0
    pts = []
    for c in coords:
        pt_x = max(0, min(img_w - 1, int(round(c.get("x", 0) * factor))))
        pt_y = max(0, min(img_h - 1, int(round(c.get("y", 0) * factor))))
        pts.append([pt_x, pt_y])
    return np.array(pts, dtype=np.int32)


# ---------------------------------------------------------------------------
# Shadow-Invariant Light/White Surface Detection
# ---------------------------------------------------------------------------
def check_white_surface_occupancy(img_cv, slots, settings=None):
    """
    Detect objects inside slots drawn on light/white surfaces (e.g. paper demos)
    while staying invariant to soft shadows and ignoring hand-drawn border lines.

    On dark outdoor/asphalt parking lots (auto mode), automatically skips so
    dark pavement is never falsely flagged as occupied.
    """
    if not slots:
        return []

    settings = settings or {}
    if not settings.get("enabled", True):
        return []

    mode = settings.get("mode", "auto")  # "auto" | "force"
    sat_thresh = settings.get("sat_thresh", 45)
    dark_thresh = settings.get("dark_thresh", 32.0)
    chroma_thresh = settings.get("chroma_thresh", 16.0)
    min_area_ratio = settings.get("min_area_ratio", 0.06)

    img_h, img_w = img_cv.shape[:2]
    hsv = cv2.cvtColor(img_cv, cv2.COLOR_BGR2HSV)
    lab = cv2.cvtColor(img_cv, cv2.COLOR_BGR2LAB)

    hsv_s = hsv[:, :, 1]
    lab_l = lab[:, :, 0]
    da = lab[:, :, 1].astype(np.float32) - 128.0
    db = lab[:, :, 2].astype(np.float32) - 128.0
    chroma = np.sqrt(da * da + db * db)
    morph_kernel = np.ones((3, 3), np.uint8)

    synthesized_detections = []

    for slot in slots:
        coords = slot.get("coordinates", [])
        if len(coords) < 3:
            continue

        pts = scale_slot_polygon(coords, img_w, img_h)
        xs, ys = pts[:, 0], pts[:, 1]
        min_x, max_x = int(xs.min()), int(xs.max())
        min_y, max_y = int(ys.min()), int(ys.max())
        bw = max(1, max_x - min_x)
        bh = max(1, max_y - min_y)

        slot_mask = np.zeros((img_h, img_w), dtype=np.uint8)
        cv2.fillPoly(slot_mask, [pts], 255)

        # Erode interior (~12% of smaller dimension) to exclude hand-drawn border lines
        erode_k = max(5, int(min(bw, bh) * 0.12))
        if erode_k % 2 == 0:
            erode_k += 1
        inner_mask = cv2.erode(slot_mask, np.ones((erode_k, erode_k), np.uint8))
        inner_area = int(np.count_nonzero(inner_mask))
        if inner_area == 0:
            inner_mask = slot_mask
            inner_area = int(np.count_nonzero(slot_mask))
        if inner_area == 0:
            continue

        # Measure local paper background around the slot (expanded neighborhood ring)
        pad_x = max(20, int(bw * 0.5))
        pad_y = max(20, int(bh * 0.5))
        rx1 = max(0, min_x - pad_x)
        ry1 = max(0, min_y - pad_y)
        rx2 = min(img_w, max_x + pad_x)
        ry2 = min(img_h, max_y + pad_y)

        roi_slot = slot_mask[ry1:ry2, rx1:rx2]
        roi_l = lab_l[ry1:ry2, rx1:rx2]
        roi_s = hsv_s[ry1:ry2, rx1:rx2]

        ring_pixels_l = roi_l[roi_slot == 0]
        ring_pixels_s = roi_s[roi_slot == 0]
        if len(ring_pixels_l) < 50:
            ring_pixels_l = roi_l.ravel()
            ring_pixels_s = roi_s.ravel()

        bg_l = float(np.percentile(ring_pixels_l, 85))
        bg_s = float(np.median(ring_pixels_s))

        # Skip non-white surfaces (e.g. asphalt/dark concrete parking lots) in auto mode
        if mode != "force" and (bg_l < 145.0 or bg_s > 60.0):
            continue

        # Work within slot bounding ROI for speed
        s_inner = inner_mask[min_y:max_y + 1, min_x:max_x + 1]
        s_l = lab_l[min_y:max_y + 1, min_x:max_x + 1].astype(np.float32)
        s_s = hsv_s[min_y:max_y + 1, min_x:max_x + 1]
        s_chroma = chroma[min_y:max_y + 1, min_x:max_x + 1]

        dark_diff = bg_l - s_l
        fg_dark = (dark_diff > dark_thresh) | (s_l < 100.0)
        fg_color = (s_chroma > chroma_thresh) & (s_s > sat_thresh)

        fg_mask = ((fg_dark | fg_color) & (s_inner == 255)).astype(np.uint8) * 255
        fg_mask = cv2.morphologyEx(fg_mask, cv2.MORPH_OPEN, morph_kernel)

        object_pixels = int(np.count_nonzero(fg_mask))
        ratio = object_pixels / float(inner_area)

        print(
            f"[WhiteSurface] Slot {slot.get('slotNumber')}: fg_ratio={ratio:.4f} "
            f"(bg_l={bg_l:.1f}, bg_s={bg_s:.1f}, thresh={min_area_ratio})",
            flush=True,
        )

        if ratio >= min_area_ratio:
            synthesized_detections.append({
                "class": "object",
                "confidence": round(float(min(0.99, ratio * 2.0)), 3),
                "bbox": [float(min_x), float(min_y), float(max_x), float(max_y)],
                "slotNumber": slot.get("slotNumber"),
                "fg_ratio": round(float(ratio), 4),
            })

    return synthesized_detections


# ---------------------------------------------------------------------------
# Slot Occupancy Fusion (YOLO polygon overlap + White Surface)
# ---------------------------------------------------------------------------
def evaluate_slots(img_cv, slots, yolo_detections, white_surface_dets):
    """Match YOLO bounding boxes and surface detections against each slot polygon."""
    if not slots:
        return []

    img_h, img_w = img_cv.shape[:2]
    ws_by_slot = {
        d.get("slotNumber"): d for d in white_surface_dets if d.get("slotNumber") is not None
    }

    slot_results = []
    for slot in slots:
        slot_num = slot.get("slotNumber")
        coords = slot.get("coordinates", [])
        if len(coords) < 3:
            slot_results.append({
                "slotNumber": slot_num,
                "occupied": False,
                "source": "none",
                "confidence": 0.0,
                "detectedClass": None,
            })
            continue

        pts = scale_slot_polygon(coords, img_w, img_h)
        slot_mask = np.zeros((img_h, img_w), dtype=np.uint8)
        cv2.fillPoly(slot_mask, [pts], 255)
        slot_area = float(np.count_nonzero(slot_mask))

        occupied = False
        source = "none"
        best_conf = 0.0
        detected_class = None

        if slot_area > 0:
            for det in yolo_detections:
                x1, y1, x2, y2 = det["bbox"]
                ix1 = max(0, int(round(x1)))
                iy1 = max(0, int(round(y1)))
                ix2 = min(img_w, int(round(x2)))
                iy2 = min(img_h, int(round(y2)))
                if ix2 <= ix1 or iy2 <= iy1:
                    continue

                inter_area = float(np.count_nonzero(slot_mask[iy1:iy2, ix1:ix2]))
                bbox_area = float(max(1, (ix2 - ix1) * (iy2 - iy1)))
                slot_overlap = inter_area / slot_area
                bbox_overlap = inter_area / bbox_area

                cx = (x1 + x2) / 2.0
                cy = (y1 + y2) / 2.0
                lower_cy = y1 + 0.75 * (y2 - y1)

                center_in = cv2.pointPolygonTest(pts, (cx, cy), False) >= 0
                lower_in = cv2.pointPolygonTest(pts, (cx, lower_cy), False) >= 0

                if (
                    slot_overlap >= 0.18
                    or bbox_overlap >= 0.35
                    or (center_in and slot_overlap >= 0.08)
                    or (lower_in and slot_overlap >= 0.10)
                ):
                    occupied = True
                    source = "yolo"
                    if det["confidence"] > best_conf:
                        best_conf = det["confidence"]
                        detected_class = det["class"]

        if not occupied and slot_num in ws_by_slot:
            ws_det = ws_by_slot[slot_num]
            occupied = True
            source = "white_surface"
            best_conf = ws_det["confidence"]
            detected_class = ws_det["class"]

        slot_results.append({
            "slotNumber": slot_num,
            "occupied": occupied,
            "source": source,
            "confidence": round(float(best_conf), 3),
            "detectedClass": detected_class,
        })

    return slot_results


# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------
@app.route("/health", methods=["GET"])
def health():
    return jsonify({"status": "ok", "model": "YOLOv5n-ONNX", "runtime": "OpenCV-DNN"})


@app.route("/demo-frame", methods=["GET"])
def demo_frame():
    """Serve local demo camera_frame.jpg for offline testing/demo."""
    if not os.path.exists(DEMO_FRAME_PATH):
        return jsonify({"error": "Demo frame not found"}), 404
    return send_file(DEMO_FRAME_PATH, mimetype="image/jpeg")


@app.route("/detect", methods=["POST"])
def detect():
    """
    Run YOLO vehicle detection + slot-aware occupancy analysis on a CCTV frame.

    Request:  { "url": "<cctv_url>", "slots": [...] }  or  { "frame_b64": "<base64_jpeg>", "slots": [...] }
    """
    data = request.get_json(silent=True)
    if not data:
        return jsonify({"error": "Request body must be JSON"}), 400

    img = None
    if data.get("url"):
        try:
            img = fetch_frame(data["url"])
        except Exception as exc:
            return jsonify({"error": f"Failed to fetch CCTV frame: {exc}"}), 500
    elif data.get("frame_b64"):
        try:
            img = Image.open(BytesIO(base64.b64decode(data["frame_b64"]))).convert("RGB")
        except Exception as exc:
            return jsonify({"error": f"Failed to decode frame: {exc}"}), 400
    else:
        return jsonify({"error": "Provide 'url' or 'frame_b64'"}), 400

    img_w, img_h = img.size
    img_cv = cv2.cvtColor(np.array(img), cv2.COLOR_RGB2BGR)

    yolo_detections = run_yolo(img_cv)
    print(
        f"[YOLO] Source: {data.get('url') or 'base64'}, Detections count: {len(yolo_detections)}",
        flush=True,
    )

    slots = data.get("slots", [])
    white_surface_settings = data.get("white_surface_detection", {})
    white_surface_dets = check_white_surface_occupancy(img_cv, slots, white_surface_settings)

    if white_surface_dets:
        print(
            f"[WhiteSurface] Adding {len(white_surface_dets)} synthesized detections",
            flush=True,
        )

    all_detections = list(yolo_detections) + list(white_surface_dets)
    slot_results = evaluate_slots(img_cv, slots, yolo_detections, white_surface_dets)

    return jsonify({
        "detections": all_detections,
        "slot_results": slot_results,
        "img_width": img_w,
        "img_height": img_h,
        "count": len(all_detections),
    })


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000, debug=False)
