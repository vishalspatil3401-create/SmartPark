import os
from fastapi import APIRouter, HTTPException, Request, Query
from typing import Optional
from bson import ObjectId
import httpx

from config.db import get_database
from services.background_detector import get_detector_status, scan_area

router = APIRouter(prefix="/api/yolo", tags=["YOLO AI Detection"])

YOLO_SERVICE_URL = os.getenv("YOLO_SERVICE_URL", "http://127.0.0.1:5000/detect")


@router.get("/status")
async def get_yolo_status(area_id: Optional[str] = Query(default=None)):
    return get_detector_status(area_id)


@router.post("/scan/{area_id}")
async def trigger_area_scan(area_id: str):
    db = get_database()
    try:
        area_obj_id = ObjectId(area_id)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid area ID format")

    area = await db.parking_areas.find_one({"_id": area_obj_id})
    if not area:
        raise HTTPException(status_code=404, detail="Parking area not found")

    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            result = await scan_area(area, client, db, force_immediate=True)
            return {"success": True, "result": result}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Scan failed: {str(e)}")


@router.post("/detect")
async def detect_yolo_slots(request: Request):
    try:
        body = await request.json()
        async with httpx.AsyncClient() as client:
            resp = await client.post(YOLO_SERVICE_URL, json=body, timeout=15.0)
            if resp.status_code != 200:
                raise HTTPException(status_code=resp.status_code, detail=resp.text)
            return resp.json()
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"YOLO detection error: {str(e)}")
