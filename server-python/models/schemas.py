from pydantic import BaseModel, EmailStr, Field
from typing import List, Optional, Literal
from datetime import datetime

# --- Auth Models ---
class UserRegisterSchema(BaseModel):
    name: str
    email: EmailStr
    password: str
    phone: Optional[str] = ""
    role: Optional[Literal["user", "admin"]] = "user"

class UserLoginSchema(BaseModel):
    email: EmailStr
    password: str

class UserResponseSchema(BaseModel):
    id: str = Field(alias="_id")
    name: str
    email: str
    phone: Optional[str] = ""
    role: str
    token: Optional[str] = None

# --- Location & Slot Coordinate Models ---
class LocationSchema(BaseModel):
    address: Optional[str] = ""
    lat: Optional[float] = 0.0
    lng: Optional[float] = 0.0

class CoordinateSchema(BaseModel):
    x: float
    y: float

class SlotItemSchema(BaseModel):
    slotNumber: str
    floor: Optional[str] = "Ground Floor"
    coordinates: List[CoordinateSchema] = []

class SlotBatchCreateSchema(BaseModel):
    slots: List[SlotItemSchema]

class SlotStatusUpdateSchema(BaseModel):
    status: Literal["empty", "occupied", "reserved"]

# --- Parking Area Models ---
class ParkingAreaCreateSchema(BaseModel):
    name: str
    branch: Optional[str] = "Main Branch"
    location: LocationSchema
    cctvUrl: Optional[str] = ""
    pricePerHour: Optional[float] = 50.0
    image: Optional[str] = ""
    totalFloors: Optional[int] = 1
    floors: Optional[List[str]] = None
    initialSlots: Optional[int] = 0
    slotPrefix: Optional[str] = "A"

class ParkingAreaUpdateSchema(BaseModel):
    name: Optional[str] = None
    branch: Optional[str] = None
    location: Optional[LocationSchema] = None
    cctvUrl: Optional[str] = None
    pricePerHour: Optional[float] = None
    image: Optional[str] = None
    totalFloors: Optional[int] = None
    floors: Optional[List[str]] = None

# --- Booking Models ---
class BookingCreateSchema(BaseModel):
    parkingAreaId: str
    slotId: str
    bookingDate: str
    paymentId: Optional[str] = ""
    orderId: Optional[str] = ""
    amount: float

# --- Payment Models ---
class CreateOrderSchema(BaseModel):
    amount: float
    currency: Optional[str] = "INR"
    receipt: Optional[str] = None

class VerifyPaymentSchema(BaseModel):
    razorpay_order_id: str
    razorpay_payment_id: str
    razorpay_signature: str
