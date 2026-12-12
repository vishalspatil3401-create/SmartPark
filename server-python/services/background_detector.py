"""
Background AI Auto-Detection Worker.
Periodically fetches CCTV frames for all parking areas with a configured cctvUrl,
runs inference via the Python YOLO microservice, applies temporal smoothing,
and updates non-reserved slot statuses in the database.
"""

import asyncio
import os
from datetime import datetime, timezone
from typing import Dict, Any, Optional
import httpx

from config.db import get_database

YOLO_SERVICE_URL = os.getenv("YOLO_SERVICE_URL", "http://127.0.0.1:5000/detect")
AI_POLL_INTERVAL = float(os.getenv("AI_POLL_INTERVAL", "2.0"))
CONFIRM_SCANS = int(os.getenv("AI_CONFIRM_SCANS", "2"))

_worker_task: Optional[asyncio.Task] = None
_stop_event: Optional[asyncio.Event] = None

# Per-slot temporal streak: { slot_id_str: {"target": "empty"|"occupied", "count": int, "initialized": bool} }
_slot_streaks: Dict[str, Dict[str, Any]] = {}

# Live status telemetry exposed by GET /api/yolo/status
_telemetry: Dict[str, Any] = {
    "running": False,
    "pollIntervalSeconds": AI_POLL_INTERVAL,
    "yoloServiceUrl": YOLO_SERVICE_URL,
    "yoloReachable": None,
    "lastCycleAt": None,
    "lastError": None,
    "areas": {},
}


def get_detector_status(area_id: Optional[str] = None) -> Dict[str, Any]:
    if area_id:
        return {
            "running": _telemetry["running"],
            "yoloReachable": _telemetry["yoloReachable"],
            "lastCycleAt": _telemetry["lastCycleAt"],
            "area": _telemetry["areas"].get(area_id),
        }
    return dict(_telemetry)


def _point_in_polygon(px: float, py: float, polygon: list) -> bool:
    inside = False
    n = len(polygon)
    j = n - 1
    for i in range(n):
        xi, yi = polygon[i]["x"], polygon[i]["y"]
        xj, yj = polygon[j]["x"], polygon[j]["y"]
        if ((yi > py) != (yj > py)) and (px < (xj - xi) * (py - yi) / ((yj - yi) or 1e-9) + xi):
            inside = not inside
        j = i
    return inside


def _fallback_evaluate_slots(slots: list, payload: dict) -> Dict[str, dict]:
    """Fallback polygon matching if YOLO response omits slot_results."""
    img_w = payload.get("img_width") or 800
    scale = 800.0 / float(img_w)
    detections = payload.get("detections", [])

    by_slot_num: Dict[str, dict] = {}
    for slot in slots:
        slot_num = slot.get("slotNumber")
        coords = slot.get("coordinates", [])
        occupied = False
        source = "none"
        conf = 0.0

        for det in detections:
            if det.get("slotNumber") == slot_num:
                occupied = True
                source = "white_surface"
                conf = float(det.get("confidence", 0.5))
                break
            bbox = det.get("bbox")
            if bbox and len(coords) >= 3:
                cx = ((bbox[0] + bbox[2]) / 2.0) * scale
                cy = ((bbox[1] + bbox[3]) / 2.0) * scale
                if _point_in_polygon(cx, cy, coords):
                    occupied = True
                    source = "yolo"
                    conf = float(det.get("confidence", 0.5))
                    break

        by_slot_num[slot_num] = {
            "slotNumber": slot_num,
            "occupied": occupied,
            "source": source,
            "confidence": conf,
        }
    return by_slot_num


async def scan_area(area: dict, client: httpx.AsyncClient, db, force_immediate: bool = False) -> Dict[str, Any]:
    area_id_str = str(area["_id"])
    cctv_url = (area.get("cctvUrl") or "").strip()
    if not cctv_url:
        return {"skipped": True, "reason": "No cctvUrl"}

    slots = await db.slots.find({"parkingAreaId": area["_id"]}).to_list(length=200)
    drawable_slots = [s for s in slots if len(s.get("coordinates") or []) >= 3]
    if not drawable_slots:
        _telemetry["areas"][area_id_str] = {
            "name": area.get("name"),
            "lastScanAt": datetime.now(timezone.utc).isoformat(),
            "status": "no_slots",
            "slotsCount": len(slots),
            "error": None,
        }
        return {"skipped": True, "reason": "No slot polygons defined"}

    req_payload = {
        "url": cctv_url,
        "slots": [
            {
                "slotNumber": s.get("slotNumber"),
                "coordinates": s.get("coordinates", []),
            }
            for s in drawable_slots
        ],
    }

    resp = await client.post(YOLO_SERVICE_URL, json=req_payload)
    if resp.status_code != 200:
        raise RuntimeError(f"YOLO service returned {resp.status_code}: {resp.text[:200]}")

    data = resp.json()
    _telemetry["yoloReachable"] = True
    _telemetry["lastError"] = None

    slot_results_list = data.get("slot_results")
    if isinstance(slot_results_list, list):
        results_by_num = {r.get("slotNumber"): r for r in slot_results_list}
    else:
        results_by_num = _fallback_evaluate_slots(drawable_slots, data)

    updated = 0
    for slot in drawable_slots:
        slot_id_str = str(slot["_id"])
        current_status = slot.get("status", "empty")
        # Never override manually/payment reserved slots
        if current_status == "reserved":
            _slot_streaks.pop(slot_id_str, None)
            continue

        res = results_by_num.get(slot.get("slotNumber"))
        if not res:
            continue

        target_status = "occupied" if res.get("occupied") else "empty"
        streak = _slot_streaks.get(slot_id_str)

        if streak is None:
            # First observation for this slot: apply immediately so startup converges in 1 cycle
            _slot_streaks[slot_id_str] = {
                "target": target_status,
                "count": 1,
                "initialized": True,
            }
            should_apply = True
        elif streak["target"] == target_status:
            streak["count"] += 1
            should_apply = force_immediate or (streak["count"] >= CONFIRM_SCANS)
        else:
            streak["target"] = target_status
            streak["count"] = 1
            should_apply = force_immediate

        if should_apply and target_status != current_status:
            await db.slots.update_one(
                {"_id": slot["_id"]},
                {"$set": {"status": target_status, "updatedAt": datetime.utcnow()}},
            )
            updated += 1

    area_info = {
        "name": area.get("name"),
        "lastScanAt": datetime.now(timezone.utc).isoformat(),
        "status": "active",
        "detectionsCount": data.get("count", 0),
        "slotsScanned": len(drawable_slots),
        "updatedSlots": updated,
        "error": None,
    }
    _telemetry["areas"][area_id_str] = area_info
    return area_info


async def _detection_loop():
    _telemetry["running"] = True
    print(f"[AI Worker] Background detection loop started (interval={AI_POLL_INTERVAL}s)")

    async with httpx.AsyncClient(timeout=12.0) as client:
        while _stop_event and not _stop_event.is_set():
            try:
                db = get_database()
                areas = await db.parking_areas.find().to_list(length=100)
                for area in areas:
                    if _stop_event.is_set():
                        break
                    cctv_url = (area.get("cctvUrl") or "").strip()
                    if not cctv_url:
                        continue
                    area_id_str = str(area["_id"])
                    try:
                        await scan_area(area, client, db)
                    except httpx.RequestError as exc:
                        _telemetry["yoloReachable"] = False
                        _telemetry["lastError"] = f"YOLO service unreachable: {exc}"
                        _telemetry["areas"][area_id_str] = {
                            "name": area.get("name"),
                            "lastScanAt": datetime.now(timezone.utc).isoformat(),
                            "status": "yolo_unreachable",
                            "error": str(exc),
                        }
                    except Exception as exc:
                        _telemetry["areas"][area_id_str] = {
                            "name": area.get("name"),
                            "lastScanAt": datetime.now(timezone.utc).isoformat(),
                            "status": "error",
                            "error": str(exc),
                        }
                _telemetry["lastCycleAt"] = datetime.now(timezone.utc).isoformat()
            except Exception as exc:
                _telemetry["lastError"] = str(exc)
                print(f"[AI Worker] Cycle error: {exc}")

            try:
                await asyncio.wait_for(_stop_event.wait(), timeout=AI_POLL_INTERVAL)
            except asyncio.TimeoutError:
                pass

    _telemetry["running"] = False
    print("[AI Worker] Background detection loop stopped.")


def start_background_detector():
    global _worker_task, _stop_event
    if _worker_task and not _worker_task.done():
        return
    _stop_event = asyncio.Event()
    _worker_task = asyncio.create_task(_detection_loop())


async def stop_background_detector():
    global _worker_task, _stop_event
    if _stop_event:
        _stop_event.set()
    if _worker_task:
        try:
            await asyncio.wait_for(_worker_task, timeout=5.0)
        except asyncio.TimeoutError:
            _worker_task.cancel()
        _worker_task = None
