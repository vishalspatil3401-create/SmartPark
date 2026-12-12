from fastapi import APIRouter, HTTPException, Depends, Query, Response, status
from fastapi.responses import StreamingResponse
from typing import Optional, List
from bson import ObjectId
from datetime import datetime
import httpx
from config.db import get_database
from middleware.auth import get_current_user, admin_only
from models.schemas import (
    ParkingAreaCreateSchema,
    ParkingAreaUpdateSchema,
    SlotBatchCreateSchema,
    SlotStatusUpdateSchema
)

router = APIRouter(prefix="/api/parking", tags=["Parking"])

def parse_object_id(id_str: str) -> ObjectId:
    try:
        return ObjectId(id_str)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid ID format")

def _normalize_floors(total_floors: Optional[int], floors: Optional[List[str]]) -> List[str]:
    if floors:
        cleaned = [f.strip() for f in floors if f and f.strip()]
        if cleaned:
            return cleaned
    count = max(1, min(20, int(total_floors or 1)))
    if count == 1:
        return ["Ground Floor"]
    return [f"Floor {i}" for i in range(1, count + 1)]

async def get_area_slots_summary(area: dict, db) -> dict:
    area_id = area["_id"]
    total_slots = await db.slots.count_documents({"parkingAreaId": area_id})
    available_slots = await db.slots.count_documents({"parkingAreaId": area_id, "status": "empty"})
    occupied_slots = await db.slots.count_documents({"parkingAreaId": area_id, "status": "occupied"})
    reserved_slots = await db.slots.count_documents({"parkingAreaId": area_id, "status": "reserved"})
    
    area["_id"] = str(area["_id"])
    if "adminId" in area:
        area["adminId"] = str(area["adminId"])
        
    area["totalSlots"] = total_slots
    area["availableSlots"] = available_slots
    area["occupiedSlots"] = occupied_slots
    area["reservedSlots"] = reserved_slots
    area.setdefault("branch", "Main Branch")
    floors = area.get("floors") or _normalize_floors(area.get("totalFloors"), None)
    area["floors"] = floors
    area["totalFloors"] = len(floors)
    return area

@router.post("", status_code=201)
async def create_parking_area(
    area_data: ParkingAreaCreateSchema,
    current_user: dict = Depends(admin_only)
):
    db = get_database()
    admin_id_obj = parse_object_id(current_user["_id"])
    floors = _normalize_floors(area_data.totalFloors, area_data.floors)
    
    new_area = {
        "adminId": admin_id_obj,
        "name": area_data.name,
        "branch": (area_data.branch or "Main Branch").strip() or "Main Branch",
        "location": area_data.location.model_dump(),
        "cctvUrl": area_data.cctvUrl or "",
        "pricePerHour": area_data.pricePerHour if area_data.pricePerHour is not None else 50.0,
        "image": area_data.image or "",
        "floors": floors,
        "totalFloors": len(floors),
        "createdAt": datetime.utcnow()
    }
    
    result = await db.parking_areas.insert_one(new_area)
    area_id = result.inserted_id

    # Optionally auto-create initial manual slots (per floor when multi-floor)
    initial_slots = max(0, min(100, int(area_data.initialSlots or 0)))
    prefix = (area_data.slotPrefix or "A").strip() or "A"
    created_count = 0
    is_multi = len(floors) > 1
    for f_idx, floor_name in enumerate(floors, start=1):
        for i in range(1, initial_slots + 1):
            slot_num = f"F{f_idx}-{prefix}{i}" if is_multi else f"{prefix}{i}"
            await db.slots.insert_one({
                "parkingAreaId": area_id,
                "slotNumber": slot_num,
                "floor": floor_name,
                "coordinates": [],
                "status": "empty",
                "currentBookingId": None,
                "updatedAt": datetime.utcnow(),
            })
            created_count += 1
    if created_count > 0:
        await db.parking_areas.update_one({"_id": area_id}, {"$set": {"totalSlots": created_count}})

    new_area["_id"] = str(area_id)
    new_area["adminId"] = str(new_area["adminId"])
    new_area["totalSlots"] = created_count
    return new_area

@router.get("")
async def get_all_parking_areas():
    db = get_database()
    cursor = db.parking_areas.find()
    parking_areas = await cursor.to_list(length=100)
    
    results = []
    for area in parking_areas:
        # Populate admin info if needed
        if "adminId" in area:
            admin_user = await db.users.find_one({"_id": area["adminId"]})
            if admin_user:
                area["adminId"] = {
                    "_id": str(admin_user["_id"]),
                    "name": admin_user.get("name"),
                    "email": admin_user.get("email")
                }
        summary = await get_area_slots_summary(area, db)
        results.append(summary)
        
    return results

@router.get("/my")
async def get_my_parking_areas(current_user: dict = Depends(admin_only)):
    db = get_database()
    admin_id_obj = parse_object_id(current_user["_id"])
    
    cursor = db.parking_areas.find({"adminId": admin_id_obj})
    parking_areas = await cursor.to_list(length=100)
    
    results = []
    for area in parking_areas:
        summary = await get_area_slots_summary(area, db)
        results.append(summary)
        
    return results

@router.get("/current-location")
async def get_current_location_by_ip():
    """Server-side IP geolocation fallback when browser GPS is unavailable on HTTP/desktop."""
    async with httpx.AsyncClient(timeout=4.0) as client:
        for url in ("http://ip-api.com/json/", "https://ipapi.co/json/", "https://ipwho.is/"):
            try:
                resp = await client.get(url)
                if resp.status_code != 200:
                    continue
                data = resp.json()
                lat = data.get("latitude") if "latitude" in data else data.get("lat")
                lng = data.get("longitude") if "longitude" in data else data.get("lon")
                if isinstance(lat, (int, float)) and isinstance(lng, (int, float)):
                    city = data.get("city") or ""
                    region = data.get("region") or data.get("regionName") or ""
                    country = data.get("country") or data.get("country_name") or ""
                    label = ", ".join(p for p in (city, region, country) if p)
                    return {"lat": float(lat), "lng": float(lng), "label": label or "Detected Location"}
            except Exception:
                continue
    raise HTTPException(status_code=503, detail="Could not detect location")

@router.get("/proxy-stream")
async def proxy_stream(url: str = Query(...)):
    if not url:
        raise HTTPException(status_code=400, detail="URL is required")

    client = httpx.AsyncClient(follow_redirects=True, timeout=10.0)
    req = client.build_request("GET", url)
    resp = await client.send(req, stream=True)
    content_type = resp.headers.get("content-type", "image/jpeg")

    async def stream_generator():
        try:
            async for chunk in resp.aiter_bytes():
                yield chunk
        finally:
            await resp.aclose()
            await client.aclose()

    return StreamingResponse(
        stream_generator(),
        media_type=content_type,
        headers={
            "Access-Control-Allow-Origin": "*",
            "Cross-Origin-Resource-Policy": "cross-origin",
            "Cache-Control": "no-cache",
        }
    )

@router.get("/{id}")
async def get_parking_area_by_id(id: str):
    db = get_database()
    area_obj_id = parse_object_id(id)
    
    area = await db.parking_areas.find_one({"_id": area_obj_id})
    if not area:
        raise HTTPException(status_code=404, detail="Parking area not found")
        
    if "adminId" in area:
        admin_user = await db.users.find_one({"_id": area["adminId"]})
        if admin_user:
            area["adminId"] = {
                "_id": str(admin_user["_id"]),
                "name": admin_user.get("name"),
                "email": admin_user.get("email")
            }
            
    area["_id"] = str(area["_id"])
    area.setdefault("branch", "Main Branch")
    floors = area.get("floors") or _normalize_floors(area.get("totalFloors"), None)
    area["floors"] = floors
    area["totalFloors"] = len(floors)
    
    # Fetch slots for this area
    slots_cursor = db.slots.find({"parkingAreaId": area_obj_id})
    slots = await slots_cursor.to_list(length=500)
    
    formatted_slots = []
    for s in slots:
        s["_id"] = str(s["_id"])
        s["parkingAreaId"] = str(s["parkingAreaId"])
        s.setdefault("floor", floors[0] if floors else "Ground Floor")
        if "currentBookingId" in s and s["currentBookingId"]:
            s["currentBookingId"] = str(s["currentBookingId"])
        formatted_slots.append(s)
        
    area["slots"] = formatted_slots
    return area

@router.put("/{id}")
async def update_parking_area(
    id: str,
    area_data: ParkingAreaUpdateSchema,
    current_user: dict = Depends(admin_only)
):
    db = get_database()
    area_obj_id = parse_object_id(id)
    
    area = await db.parking_areas.find_one({"_id": area_obj_id})
    if not area:
        raise HTTPException(status_code=404, detail="Parking area not found")
        
    if str(area["adminId"]) != current_user["_id"]:
        raise HTTPException(status_code=403, detail="Not authorized to update this parking area")
        
    update_fields = {}
    if area_data.name is not None:
        update_fields["name"] = area_data.name
    if area_data.branch is not None:
        update_fields["branch"] = area_data.branch.strip() or "Main Branch"
    if area_data.location is not None:
        update_fields["location"] = area_data.location.model_dump()
    if area_data.cctvUrl is not None:
        update_fields["cctvUrl"] = area_data.cctvUrl
    if area_data.pricePerHour is not None:
        update_fields["pricePerHour"] = area_data.pricePerHour
    if area_data.image is not None:
        update_fields["image"] = area_data.image
    if area_data.totalFloors is not None or area_data.floors is not None:
        floors = _normalize_floors(area_data.totalFloors, area_data.floors)
        update_fields["floors"] = floors
        update_fields["totalFloors"] = len(floors)

    if update_fields:
        await db.parking_areas.update_one({"_id": area_obj_id}, {"$set": update_fields})
        
    updated = await db.parking_areas.find_one({"_id": area_obj_id})
    updated["_id"] = str(updated["_id"])
    updated["adminId"] = str(updated["adminId"])
    return updated

@router.post("/{id}/slots")
async def save_slots(
    id: str,
    batch_data: SlotBatchCreateSchema,
    current_user: dict = Depends(admin_only)
):
    db = get_database()
    area_obj_id = parse_object_id(id)
    
    area = await db.parking_areas.find_one({"_id": area_obj_id})
    if not area:
        raise HTTPException(status_code=404, detail="Parking area not found")
        
    if str(area["adminId"]) != current_user["_id"]:
        raise HTTPException(status_code=403, detail="Not authorized")
        
    created_slots = []
    known_floors = list(area.get("floors") or _normalize_floors(area.get("totalFloors"), None))
    for slot_item in batch_data.slots:
        coords = [c.model_dump() for c in slot_item.coordinates]
        slot_floor = (slot_item.floor or "Ground Floor").strip() or "Ground Floor"
        if slot_floor not in known_floors:
            known_floors.append(slot_floor)
        existing = await db.slots.find_one({
            "parkingAreaId": area_obj_id,
            "slotNumber": slot_item.slotNumber
        })
        
        if existing:
            final_coords = coords if coords else existing.get("coordinates", [])
            final_floor = slot_floor if slot_item.floor else existing.get("floor", "Ground Floor")
            await db.slots.update_one(
                {"_id": existing["_id"]},
                {"$set": {"coordinates": final_coords, "floor": final_floor, "updatedAt": datetime.utcnow()}}
            )
            existing["coordinates"] = final_coords
            existing["floor"] = final_floor
            existing["_id"] = str(existing["_id"])
            existing["parkingAreaId"] = str(existing["parkingAreaId"])
            if existing.get("currentBookingId"):
                existing["currentBookingId"] = str(existing["currentBookingId"])
            created_slots.append(existing)
        else:
            new_slot = {
                "parkingAreaId": area_obj_id,
                "slotNumber": slot_item.slotNumber,
                "floor": slot_floor,
                "coordinates": coords,
                "status": "empty",
                "currentBookingId": None,
                "updatedAt": datetime.utcnow()
            }
            res = await db.slots.insert_one(new_slot)
            new_slot["_id"] = str(res.inserted_id)
            new_slot["parkingAreaId"] = str(new_slot["parkingAreaId"])
            created_slots.append(new_slot)

    # Update total slots & floors count
    total_slots = await db.slots.count_documents({"parkingAreaId": area_obj_id})
    await db.parking_areas.update_one(
        {"_id": area_obj_id},
        {"$set": {"totalSlots": total_slots, "floors": known_floors, "totalFloors": len(known_floors)}}
    )
    
    return created_slots

@router.put("/{id}/slots/{slot_id}/status")
async def update_slot_status(
    id: str,
    slot_id: str,
    status_data: SlotStatusUpdateSchema,
    current_user: dict = Depends(admin_only)
):
    db = get_database()
    slot_obj_id = parse_object_id(slot_id)
    
    slot = await db.slots.find_one({"_id": slot_obj_id})
    if not slot:
        raise HTTPException(status_code=404, detail="Slot not found")
        
    update_dict = {"status": status_data.status}
    if status_data.status == "empty":
        update_dict["currentBookingId"] = None
        
    await db.slots.update_one({"_id": slot_obj_id}, {"$set": update_dict})
    
    updated_slot = await db.slots.find_one({"_id": slot_obj_id})
    updated_slot["_id"] = str(updated_slot["_id"])
    updated_slot["parkingAreaId"] = str(updated_slot["parkingAreaId"])
    return updated_slot

@router.put("/{id}/slots/{slot_id}/free")
async def free_slot(
    id: str,
    slot_id: str,
    current_user: dict = Depends(admin_only)
):
    db = get_database()
    slot_obj_id = parse_object_id(slot_id)
    
    slot = await db.slots.find_one({"_id": slot_obj_id})
    if not slot:
        raise HTTPException(status_code=404, detail="Slot not found")
        
    if slot.get("currentBookingId"):
        try:
            booking_id = parse_object_id(str(slot["currentBookingId"]))
            await db.bookings.update_one({"_id": booking_id}, {"$set": {"status": "completed"}})
        except Exception:
            pass
            
    await db.slots.update_one(
        {"_id": slot_obj_id},
        {"$set": {"status": "empty", "currentBookingId": None}}
    )
    
    updated_slot = await db.slots.find_one({"_id": slot_obj_id})
    updated_slot["_id"] = str(updated_slot["_id"])
    updated_slot["parkingAreaId"] = str(updated_slot["parkingAreaId"])
    return {"message": "Slot freed successfully", "slot": updated_slot}

@router.delete("/{id}/slots/{slot_id}")
async def delete_slot(
    id: str,
    slot_id: str,
    current_user: dict = Depends(admin_only)
):
    db = get_database()
    area_obj_id = parse_object_id(id)
    slot_obj_id = parse_object_id(slot_id)
    
    await db.slots.delete_one({"_id": slot_obj_id})
    
    total_slots = await db.slots.count_documents({"parkingAreaId": area_obj_id})
    await db.parking_areas.update_one({"_id": area_obj_id}, {"$set": {"totalSlots": total_slots}})
    
    return {"message": "Slot deleted successfully"}

@router.delete("/{id}")
async def delete_parking_area(
    id: str,
    current_user: dict = Depends(admin_only)
):
    db = get_database()
    area_obj_id = parse_object_id(id)

    area = await db.parking_areas.find_one({"_id": area_obj_id})
    if not area:
        raise HTTPException(status_code=404, detail="Parking area not found")

    if str(area["adminId"]) != current_user["_id"]:
        raise HTTPException(status_code=403, detail="Not authorized to delete this parking area")

    # Delete all slots in this parking area
    slots = await db.slots.find({"parkingAreaId": area_obj_id}).to_list(length=500)
    for s in slots:
        await db.slots.delete_one({"_id": s["_id"]})

    await db.parking_areas.delete_one({"_id": area_obj_id})
    return {"message": "Parking area deleted successfully"}
