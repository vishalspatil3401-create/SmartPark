import os
from contextlib import asynccontextmanager
import uvicorn
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, FileResponse
from fastapi.staticfiles import StaticFiles
from dotenv import load_dotenv

# Load env variables
load_dotenv()

from config.db import ping_db, is_using_local_fallback
from routes.auth_routes import router as auth_router
from routes.parking_routes import router as parking_router
from routes.booking_routes import router as booking_router
from routes.payment_routes import router as payment_router
from routes.yolo_routes import router as yolo_router
from services.background_detector import (
    start_background_detector,
    stop_background_detector,
    get_detector_status,
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    print("SmartPark Python FastAPI server starting up...")
    await ping_db()
    start_background_detector()
    try:
        yield
    finally:
        await stop_background_detector()


app = FastAPI(
    title="SmartPark Python API",
    description="Full-stack Smart Parking Management System backend built with Python FastAPI",
    version="1.0.0",
    lifespan=lifespan,
)

# Configure CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include Routers
app.include_router(auth_router)
app.include_router(parking_router)
app.include_router(booking_router)
app.include_router(payment_router)
app.include_router(yolo_router)


@app.get("/api/health")
async def health_check():
    status = get_detector_status()
    return {
        "status": "OK",
        "message": "SmartPark Python API is running",
        "framework": "FastAPI",
        "dbMode": "local_fallback" if is_using_local_fallback() else "mongodb",
        "aiWorkerRunning": status.get("running", False),
    }


# Serve Frontend Static Assets & SPA Catch-All
dist_path = os.path.join(os.path.dirname(os.path.dirname(__file__)), "dist")
if os.path.exists(dist_path):
    assets_path = os.path.join(dist_path, "assets")
    if os.path.exists(assets_path):
        app.mount("/assets", StaticFiles(directory=assets_path), name="assets")

    @app.get("/{full_path:path}")
    async def serve_spa(request: Request, full_path: str):
        if full_path.startswith("api") or full_path.startswith("yolo"):
            return JSONResponse(status_code=404, content={"message": "Not Found"})
        target_file = os.path.join(dist_path, full_path)
        if full_path and os.path.exists(target_file) and os.path.isfile(target_file):
            return FileResponse(target_file)
        return FileResponse(os.path.join(dist_path, "index.html"))


@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    print(f"Global Error: {exc}")
    return JSONResponse(
        status_code=500,
        content={"message": "Something went wrong!", "error": str(exc)},
    )


if __name__ == "__main__":
    port = int(os.getenv("PORT", 8000))
    uvicorn.run("main:app", host="0.0.0.0", port=port, reload=True)
