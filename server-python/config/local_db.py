"""
Lightweight persistent JSON-backed async MongoDB-compatible fallback.
Activated automatically only when MongoDB Atlas / local mongod is unreachable.
"""

import copy
import json
import os
import threading
from datetime import datetime
from bson import ObjectId


def _serialize(obj):
    if isinstance(obj, ObjectId):
        return {"$oid": str(obj)}
    if isinstance(obj, datetime):
        return {"$dt": obj.isoformat()}
    if isinstance(obj, dict):
        return {k: _serialize(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [_serialize(v) for v in obj]
    return obj


def _deserialize(obj):
    if isinstance(obj, dict):
        if set(obj.keys()) == {"$oid"}:
            return ObjectId(obj["$oid"])
        if set(obj.keys()) == {"$dt"}:
            return datetime.fromisoformat(obj["$dt"])
        return {k: _deserialize(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [_deserialize(v) for v in obj]
    return obj


def _match_query(doc: dict, query: dict) -> bool:
    if not query:
        return True
    for key, val in query.items():
        if key == "$or":
            if not any(_match_query(doc, sub_q) for sub_q in val):
                return False
            continue
        doc_val = doc.get(key)
        if isinstance(val, dict):
            for op, target in val.items():
                if op == "$ne" and doc_val == target:
                    return False
                elif op == "$in" and doc_val not in target:
                    return False
                elif op == "$nin" and doc_val in target:
                    return False
        else:
            if doc_val != val:
                return False
    return True


class _InsertOneResult:
    def __init__(self, inserted_id):
        self.inserted_id = inserted_id


class _UpdateResult:
    def __init__(self, matched_count, modified_count):
        self.matched_count = matched_count
        self.modified_count = modified_count


class _DeleteResult:
    def __init__(self, deleted_count):
        self.deleted_count = deleted_count


class LocalCursor:
    def __init__(self, docs: list):
        self._docs = docs

    def sort(self, key: str, direction: int = 1):
        reverse = direction < 0
        self._docs.sort(
            key=lambda d: (d.get(key) is None, d.get(key, "")),
            reverse=reverse,
        )
        return self

    async def to_list(self, length: int = 100):
        if length is None:
            return [copy.deepcopy(d) for d in self._docs]
        return [copy.deepcopy(d) for d in self._docs[:length]]


class LocalCollection:
    def __init__(self, db_ref, name: str):
        self._db = db_ref
        self._name = name

    def _rows(self):
        return self._db._data.setdefault(self._name, [])

    async def find_one(self, query: dict = None):
        with self._db._lock:
            for doc in self._rows():
                if _match_query(doc, query or {}):
                    return copy.deepcopy(doc)
        return None

    def find(self, query: dict = None):
        with self._db._lock:
            matched = [
                copy.deepcopy(doc)
                for doc in self._rows()
                if _match_query(doc, query or {})
            ]
        return LocalCursor(matched)

    async def insert_one(self, document: dict):
        with self._db._lock:
            doc = copy.deepcopy(document)
            if "_id" not in doc:
                doc["_id"] = ObjectId()
            self._rows().append(doc)
            self._db._save()
            return _InsertOneResult(doc["_id"])

    async def update_one(self, query: dict, update: dict):
        with self._db._lock:
            for doc in self._rows():
                if _match_query(doc, query):
                    if "$set" in update:
                        for k, v in update["$set"].items():
                            doc[k] = copy.deepcopy(v)
                    self._db._save()
                    return _UpdateResult(1, 1)
        return _UpdateResult(0, 0)

    async def delete_one(self, query: dict):
        with self._db._lock:
            rows = self._rows()
            for idx, doc in enumerate(rows):
                if _match_query(doc, query):
                    rows.pop(idx)
                    self._db._save()
                    return _DeleteResult(1)
        return _DeleteResult(0)

    async def count_documents(self, query: dict = None) -> int:
        with self._db._lock:
            return sum(1 for doc in self._rows() if _match_query(doc, query or {}))


class LocalDatabase:
    def __init__(self, storage_path: str):
        self._path = storage_path
        self._lock = threading.RLock()
        self._data = {"users": [], "parking_areas": [], "slots": [], "bookings": []}
        self._load()

        self.users = LocalCollection(self, "users")
        self.parking_areas = LocalCollection(self, "parking_areas")
        self.slots = LocalCollection(self, "slots")
        self.bookings = LocalCollection(self, "bookings")

    def _load(self):
        if os.path.exists(self._path):
            try:
                with open(self._path, "r", encoding="utf-8") as f:
                    loaded = _deserialize(json.load(f))
                if isinstance(loaded, dict):
                    self._data.update(loaded)
            except Exception as exc:
                print(f"[LocalDB] Failed to load {self._path}: {exc}")

    def _save(self):
        os.makedirs(os.path.dirname(self._path), exist_ok=True)
        tmp_path = self._path + ".tmp"
        with open(tmp_path, "w", encoding="utf-8") as f:
            json.dump(_serialize(self._data), f, indent=2)
        os.replace(tmp_path, self._path)

    async def command(self, cmd: str):
        if cmd == "ping":
            return {"ok": 1}
        return {"ok": 1}

    def seed_demo_if_empty(self):
        """Seed demo admin, user, and sample parking area if local DB is brand new."""
        with self._lock:
            if self._data["users"] or self._data["parking_areas"]:
                return
            from middleware.auth import get_password_hash

            admin_id = ObjectId()
            user_id = ObjectId()
            area_id = ObjectId()
            area2_id = ObjectId()

            self._data["users"] = [
                {
                    "_id": admin_id,
                    "name": "Demo Admin",
                    "email": "admin@smartpark.com",
                    "password": get_password_hash("admin123"),
                    "phone": "9999999999",
                    "role": "admin",
                    "createdAt": datetime.utcnow(),
                },
                {
                    "_id": user_id,
                    "name": "Demo Driver",
                    "email": "user@smartpark.com",
                    "password": get_password_hash("user123"),
                    "phone": "8888888888",
                    "role": "user",
                    "createdAt": datetime.utcnow(),
                },
            ]

            self._data["parking_areas"] = [
                {
                    "_id": area_id,
                    "adminId": admin_id,
                    "name": "City Center Plaza Parking",
                    "branch": "City Center",
                    "location": {
                        "address": "MG Road, Bengaluru",
                        "lat": 12.9716,
                        "lng": 77.5946,
                    },
                    "cctvUrl": "",
                    "pricePerHour": 50.0,
                    "image": "",
                    "totalSlots": 6,
                    "createdAt": datetime.utcnow(),
                },
                {
                    "_id": area2_id,
                    "adminId": admin_id,
                    "name": "Tech Hub Block A Parking",
                    "branch": "Tech Park",
                    "location": {
                        "address": "Electronic City Phase 1, Bengaluru",
                        "lat": 12.8452,
                        "lng": 77.6602,
                    },
                    "cctvUrl": "",
                    "pricePerHour": 40.0,
                    "image": "",
                    "totalSlots": 4,
                    "createdAt": datetime.utcnow(),
                },
            ]

            self._data["slots"] = [
                {
                    "_id": ObjectId(),
                    "parkingAreaId": area_id,
                    "slotNumber": f"A{i}",
                    "coordinates": [],
                    "status": "occupied" if i == 3 else "empty",
                    "currentBookingId": None,
                    "updatedAt": datetime.utcnow(),
                }
                for i in range(1, 7)
            ] + [
                {
                    "_id": ObjectId(),
                    "parkingAreaId": area2_id,
                    "slotNumber": f"B{i}",
                    "coordinates": [],
                    "status": "occupied" if i == 2 else "empty",
                    "currentBookingId": None,
                    "updatedAt": datetime.utcnow(),
                }
                for i in range(1, 5)
            ]
            self._save()
            print("[LocalDB] Seeded demo accounts (admin@smartpark.com / user@smartpark.com) and SmartPark Demo Lot.")
