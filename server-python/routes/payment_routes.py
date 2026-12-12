import os
import hmac
import hashlib
import time
import razorpay
from fastapi import APIRouter, HTTPException, Depends, status
from middleware.auth import get_current_user
from models.schemas import CreateOrderSchema, VerifyPaymentSchema

router = APIRouter(prefix="/api/payment", tags=["Payment"])

def get_razorpay_client():
    key_id = os.getenv("RAZORPAY_KEY_ID", "rzp_test_Sfpd6caKSNJFPG")
    key_secret = os.getenv("RAZORPAY_KEY_SECRET", "8shlQ2uz8U1lColsNL5gyHg8")
    return razorpay.Client(auth=(key_id, key_secret))

@router.post("/create-order")
async def create_order(
    order_data: CreateOrderSchema,
    current_user: dict = Depends(get_current_user)
):
    try:
        client = get_razorpay_client()
        receipt_val = order_data.receipt or f"receipt_{int(time.time()*1000)}"
        
        options = {
            "amount": int(order_data.amount * 100),  # amount in paise
            "currency": order_data.currency or "INR",
            "receipt": receipt_val
        }
        
        order = client.order.create(data=options)
        return order
    except Exception as e:
        print(f"Razorpay order creation error: {e}")
        raise HTTPException(
            status_code=500,
            detail=f"Failed to create payment order: {str(e)}"
        )

@router.post("/verify")
async def verify_payment(
    verify_data: VerifyPaymentSchema,
    current_user: dict = Depends(get_current_user)
):
    try:
        key_secret = os.getenv("RAZORPAY_KEY_SECRET", "8shlQ2uz8U1lColsNL5gyHg8")
        msg = f"{verify_data.razorpay_order_id}|{verify_data.razorpay_payment_id}"
        
        expected_signature = hmac.new(
            key_secret.encode('utf-8'),
            msg.encode('utf-8'),
            hashlib.sha256
        ).hexdigest()
        
        if expected_signature == verify_data.razorpay_signature:
            return {
                "success": True,
                "message": "Payment verified successfully",
                "paymentId": verify_data.razorpay_payment_id,
                "orderId": verify_data.razorpay_order_id
            }
        else:
            raise HTTPException(
                status_code=400,
                detail="Payment verification failed: Signature mismatch"
            )
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.get("/key")
async def get_payment_key():
    key_id = os.getenv("RAZORPAY_KEY_ID", "rzp_test_Sfpd6caKSNJFPG")
    return {"key": key_id}
