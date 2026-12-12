import os
from motor.motor_asyncio import AsyncIOMotorClient
from dotenv import load_dotenv

# Load env variables from root of server-python or current working dir
load_dotenv()

MONGO_URI = os.getenv("MONGODB_URI") or os.getenv("MONGO_URI") or "mongodb://localhost:27017/smartpark"
LOCAL_DB_PATH = os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
    "data",
    "smartpark_local_db.json",
)

client = None
db = None
_local_db = None
_using_local_fallback = False


def get_database():
    global client, db, _local_db, _using_local_fallback
    if _using_local_fallback:
        if _local_db is None:
            from config.local_db import LocalDatabase
            _local_db = LocalDatabase(LOCAL_DB_PATH)
        return _local_db

    if db is None:
        client = AsyncIOMotorClient(MONGO_URI, serverSelectionTimeoutMS=4000, connectTimeoutMS=4000)
        try:
            db = client.get_default_database("smartpark")
        except Exception:
            db = client["smartpark"]
    return db


def is_using_local_fallback() -> bool:
    return _using_local_fallback


async def ping_db():
    global _using_local_fallback, _local_db
    try:
        database = get_database()
        await database.command("ping")
        if not _using_local_fallback:
            print("Connected successfully to MongoDB via Motor!")
        return True
    except Exception as e:
        print(f"MongoDB Connection Error: {e}")
        print(f"Falling back to local persistent JSON store: {LOCAL_DB_PATH}")
        _using_local_fallback = True
        from config.local_db import LocalDatabase
        _local_db = LocalDatabase(LOCAL_DB_PATH)
        _local_db.seed_demo_if_empty()
        return True
