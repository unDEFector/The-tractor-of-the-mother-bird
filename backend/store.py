"""Каталог и заявки учебного магазина."""

import re
from pathlib import Path as FilePath
from typing import Annotated, Literal

import aiosqlite
from fastapi import APIRouter, Depends, HTTPException, Path, Query
from pydantic import BaseModel, ConfigDict, Field, field_validator

from . import auth

DATABASE = FilePath(__file__).with_name("db.sqlite3")
router = APIRouter(prefix="/api", tags=["Магазин"])

# PK совпадает с номером иллюстрации в каталоге.
MODELS = [
    (
        1,
        "Беларус",
        "82.1",
        81,
        4.75,
        2350000,
        "Для посева, заготовки сена и перевозки прицепов.",
    ),
    (
        2,
        "John Deere",
        "6155M",
        155,
        6.8,
        12800000,
        "Для вспашки, культивации и работы с тяжёлой навеской.",
    ),
    (
        3,
        "YTO",
        "X1204",
        120,
        6.5,
        4790000,
        "Для обработки почвы и посева на средних площадях.",
    ),
    (
        4,
        "Скаут",
        "Т-25",
        25,
        1.6,
        590000,
        "Компактная модель для сада, теплиц и небольших участков.",
    ),
    (
        5,
        "Кировец",
        "К-742М",
        420,
        12.9,
        18500000,
        "Для глубокого рыхления и широкозахватных орудий.",
    ),
    (
        6,
        "New Holland",
        "T7.210",
        210,
        6.7,
        14700000,
        "Для полевых работ и перевозки урожая.",
    ),
]


async def initialize():
    async with aiosqlite.connect(DATABASE) as db:
        await db.executescript("""
            CREATE TABLE IF NOT EXISTS tractors (
                id INTEGER PRIMARY KEY,
                brand TEXT NOT NULL, model TEXT NOT NULL,
                power INTEGER NOT NULL, engine REAL NOT NULL,
                price INTEGER NOT NULL, description TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS orders (
                id INTEGER PRIMARY KEY,
                tractor_id INTEGER NOT NULL REFERENCES tractors(id),
                name TEXT NOT NULL, phone TEXT NOT NULL,
                quantity INTEGER NOT NULL, total INTEGER NOT NULL,
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            );
        """)
        await db.executemany(
            "INSERT OR IGNORE INTO tractors VALUES (?, ?, ?, ?, ?, ?, ?)", MODELS
        )
        await db.commit()


async def connection():
    async with aiosqlite.connect(DATABASE) as db:
        db.row_factory = aiosqlite.Row
        await db.execute("PRAGMA foreign_keys = ON")
        yield db


Database = Annotated[aiosqlite.Connection, Depends(connection)]


@router.get("/tractors")
async def catalog(
    db: Database,
    brand: str | None = None,
    min_power: Annotated[int, Query(ge=0, le=10000)] = 0,
    max_power: Annotated[int, Query(ge=0, le=10000)] = 10000,
    sort: Literal["default", "price", "-price", "power"] = "default",
):
    ordering = {
        "default": "id",
        "price": "price",
        "-price": "price DESC",
        "power": "power DESC",
    }
    rows = await db.execute_fetchall(
        """SELECT * FROM tractors WHERE (? IS NULL OR brand = ?)
           AND power BETWEEN ? AND ? ORDER BY """
        + ordering[sort],
        (brand, brand, min_power, max_power),
    )
    return [dict(row) for row in rows]


@router.get("/tractors/{tractor_id}")
async def tractor(tractor_id: Annotated[int, Path(gt=0, le=2**31 - 1)], db: Database):
    rows = await db.execute_fetchall(
        "SELECT * FROM tractors WHERE id = ?", (tractor_id,)
    )
    if not rows:
        raise HTTPException(404, "Трактор не найден.")
    return dict(rows[0])


class Order(BaseModel):
    model_config = ConfigDict(strict=True, extra="forbid", str_strip_whitespace=True)
    tractor_id: int = Field(gt=0, le=2**31 - 1)
    name: str = Field(min_length=2, max_length=80)
    phone: str = Field(pattern=r"^\+?[0-9 ()-]+$", max_length=25)
    quantity: int = Field(ge=1, le=99)

    @field_validator("phone")
    @classmethod
    def check_phone(cls, value: str):
        if not 10 <= len(re.sub(r"\D", "", value)) <= 15:
            raise ValueError("Введите от 10 до 15 цифр.")
        return value


@router.post("/orders", status_code=201)
async def place_order(order: Order, token: auth.ValidToken, db: Database):
    """Сохранить заявку. Итог рассчитывается по цене из SQLite."""
    item = await tractor(order.tractor_id, db)
    total = item["price"] * order.quantity
    cursor = await db.execute(
        """INSERT INTO orders (tractor_id, name, phone, quantity, total)
           VALUES (?, ?, ?, ?, ?)""",
        (order.tractor_id, order.name, order.phone, order.quantity, total),
    )
    await db.commit()
    return {
        "id": cursor.lastrowid,
        "tractor_id": order.tractor_id,
        "quantity": order.quantity,
        "total": total,
    }
