from fastapi import APIRouter, HTTPException, Depends, status
from bson import ObjectId
from datetime import datetime
from config.db import get_database
from middleware.auth import (
    get_password_hash,
    verify_password,
    create_access_token,
    get_current_user
)
from models.schemas import UserRegisterSchema, UserLoginSchema

router = APIRouter(prefix="/api/auth", tags=["Auth"])

@router.post("/register", status_code=201)
async def register(user_data: UserRegisterSchema):
    db = get_database()
    existing_user = await db.users.find_one({"email": user_data.email.lower()})
    if existing_user:
        raise HTTPException(
            status_code=400,
            detail="User already exists with this email"
        )
    
    hashed_pwd = get_password_hash(user_data.password)
    new_user = {
        "name": user_data.name,
        "email": user_data.email.lower(),
        "password": hashed_pwd,
        "phone": user_data.phone or "",
        "role": user_data.role or "user",
        "createdAt": datetime.utcnow()
    }
    
    result = await db.users.insert_one(new_user)
    user_id_str = str(result.inserted_id)
    token = create_access_token({"id": user_id_str})
    
    return {
        "_id": user_id_str,
        "name": new_user["name"],
        "email": new_user["email"],
        "phone": new_user["phone"],
        "role": new_user["role"],
        "token": token
    }

@router.post("/login")
async def login(credentials: UserLoginSchema):
    db = get_database()
    user = await db.users.find_one({"email": credentials.email.lower()})
    if not user:
        raise HTTPException(status_code=401, detail="Invalid email or password")
    
    if not verify_password(credentials.password, user.get("password", "")):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    
    user_id_str = str(user["_id"])
    token = create_access_token({"id": user_id_str})
    
    return {
        "_id": user_id_str,
        "name": user.get("name"),
        "email": user.get("email"),
        "phone": user.get("phone", ""),
        "role": user.get("role", "user"),
        "token": token
    }

@router.get("/me")
async def get_me(current_user: dict = Depends(get_current_user)):
    return current_user
