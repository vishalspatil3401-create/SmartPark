from fastapi import APIRouter, HTTPException, Depends, status
from bson import ObjectId
from datetime import datetime
from config.db import get_database
from middleware.auth import get_current_user, admin_only, user_only
from models.schemas import BookingCreateSchema

router = APIRouter(prefix="/api/booking", tags=["Bookings"])

def parse_object_id(id_str: str) -> ObjectId:
    try:
        return ObjectId(id_str)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid ID format")

@router.post("", status_code=201)
async def create_booking(
    booking_data: BookingCreateSchema,
    current_user: dict = Depends(get_current_user)
):
    db = get_database()
    
    # Parse slot ID
    try:
        slot_obj_id = ObjectId(booking_data.slotId)
    except Exception:
        slot_obj_id = booking_data.slotId

    # Parse parking area ID
    try:
        area_obj_id = ObjectId(booking_data.parkingAreaId)
    except Exception:
        area_obj_id = booking_data.parkingAreaId

    # Parse user ID
    try:
        user_obj_id = ObjectId(current_user["_id"])
    except Exception:
        user_obj_id = current_user["_id"]
    
    slot = await db.slots.find_one({"$or": [{"_id": slot_obj_id}, {"_id": str(booking_data.slotId)}]})
    if not slot:
        raise HTTPException(status_code=404, detail="Slot not found")
        
    if slot.get("status") == "reserved":
        raise HTTPException(status_code=400, detail="Slot is already reserved")
        
    try:
        booking_dt = datetime.fromisoformat(booking_data.bookingDate.replace('Z', '+00:00'))
    except Exception:
        booking_dt = datetime.utcnow()
        
    # Check if existing confirmed booking exists for this slot & date
    existing_booking = await db.bookings.find_one({
        "slotId": slot_obj_id,
        "bookingDate": booking_dt,
        "status": "confirmed"
    })
    
    if existing_booking:
        raise HTTPException(status_code=400, detail="Slot is already booked for this date")
        
    new_booking = {
        "userId": user_obj_id,
        "parkingAreaId": area_obj_id,
        "slotId": slot_obj_id,
        "bookingDate": booking_dt,
        "paymentId": booking_data.paymentId or "",
        "orderId": booking_data.orderId or "",
        "amount": booking_data.amount,
        "status": "confirmed",
        "createdAt": datetime.utcnow()
    }
    
    result = await db.bookings.insert_one(new_booking)
    booking_id = result.inserted_id
    
    # Update slot status
    await db.slots.update_one(
        {"_id": slot_obj_id},
        {"$set": {"status": "reserved", "currentBookingId": booking_id}}
    )
    
    # Populate response
    new_booking["_id"] = str(booking_id)
    new_booking["userId"] = {
        "_id": current_user["_id"],
        "name": current_user.get("name"),
        "email": current_user.get("email"),
        "phone": current_user.get("phone", "")
    }
    new_booking["slotId"] = {
        "_id": str(slot["_id"]),
        "slotNumber": slot.get("slotNumber"),
        "floor": slot.get("floor", "Ground Floor")
    }
    
    parking = await db.parking_areas.find_one({"_id": area_obj_id})
    if parking:
        new_booking["parkingAreaId"] = {
            "_id": str(parking["_id"]),
            "name": parking.get("name"),
            "location": parking.get("location")
        }
    else:
        new_booking["parkingAreaId"] = str(area_obj_id)
        
    return new_booking

@router.get("/my")
async def get_my_bookings(current_user: dict = Depends(get_current_user)):
    db = get_database()
    user_obj_id = parse_object_id(current_user["_id"])
    
    cursor = db.bookings.find({"userId": user_obj_id}).sort("createdAt", -1)
    bookings = await cursor.to_list(length=100)
    
    populated_bookings = []
    for b in bookings:
        b["_id"] = str(b["_id"])
        b["userId"] = str(b["userId"])
        
        # Populate Slot
        slot = await db.slots.find_one({"_id": b["slotId"]})
        if slot:
            b["slotId"] = {
                "_id": str(slot["_id"]),
                "slotNumber": slot.get("slotNumber"),
                "floor": slot.get("floor", "Ground Floor")
            }
        else:
            b["slotId"] = str(b["slotId"])
            
        # Populate ParkingArea
        parking = await db.parking_areas.find_one({"_id": b["parkingAreaId"]})
        if parking:
            b["parkingAreaId"] = {
                "_id": str(parking["_id"]),
                "name": parking.get("name"),
                "location": parking.get("location"),
                "pricePerHour": parking.get("pricePerHour")
            }
        else:
            b["parkingAreaId"] = str(b["parkingAreaId"])
            
        populated_bookings.append(b)
        
    return populated_bookings

@router.get("/parking/{parkingId}")
async def get_parking_bookings(
    parkingId: str,
    current_user: dict = Depends(admin_only)
):
    db = get_database()
    area_obj_id = parse_object_id(parkingId)
    
    parking = await db.parking_areas.find_one({"_id": area_obj_id})
    if not parking:
        raise HTTPException(status_code=404, detail="Parking area not found")
        
    if str(parking["adminId"]) != current_user["_id"]:
        raise HTTPException(status_code=403, detail="Not authorized")
        
    cursor = db.bookings.find({"parkingAreaId": area_obj_id}).sort("createdAt", -1)
    bookings = await cursor.to_list(length=100)
    
    populated_bookings = []
    for b in bookings:
        b["_id"] = str(b["_id"])
        b["parkingAreaId"] = str(b["parkingAreaId"])
        
        # Populate User
        user = await db.users.find_one({"_id": b["userId"]})
        if user:
            b["userId"] = {
                "_id": str(user["_id"]),
                "name": user.get("name"),
                "email": user.get("email"),
                "phone": user.get("phone")
            }
        else:
            b["userId"] = str(b["userId"])
            
        # Populate Slot
        slot = await db.slots.find_one({"_id": b["slotId"]})
        if slot:
            b["slotId"] = {
                "_id": str(slot["_id"]),
                "slotNumber": slot.get("slotNumber"),
                "floor": slot.get("floor", "Ground Floor"),
                "status": slot.get("status")
            }
        else:
            b["slotId"] = str(b["slotId"])
            
        populated_bookings.append(b)
        
    return populated_bookings

@router.get("/{id}")
async def get_booking_by_id(
    id: str,
    current_user: dict = Depends(get_current_user)
):
    db = get_database()
    booking_obj_id = parse_object_id(id)
    
    b = await db.bookings.find_one({"_id": booking_obj_id})
    if not b:
        raise HTTPException(status_code=404, detail="Booking not found")
        
    b["_id"] = str(b["_id"])
    
    user = await db.users.find_one({"_id": b["userId"]})
    if user:
        b["userId"] = {
            "_id": str(user["_id"]),
            "name": user.get("name"),
            "email": user.get("email"),
            "phone": user.get("phone")
        }
        
    slot = await db.slots.find_one({"_id": b["slotId"]})
    if slot:
        b["slotId"] = {
            "_id": str(slot["_id"]),
            "slotNumber": slot.get("slotNumber"),
            "floor": slot.get("floor", "Ground Floor")
        }
        
    parking = await db.parking_areas.find_one({"_id": b["parkingAreaId"]})
    if parking:
        b["parkingAreaId"] = {
            "_id": str(parking["_id"]),
            "name": parking.get("name"),
            "location": parking.get("location"),
            "pricePerHour": parking.get("pricePerHour")
        }
        
    return b
