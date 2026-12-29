import time

import aiosqlite
import pytest
from httpx import ASGITransport, AsyncClient

from backend import auth, store
from backend.app import app

pytestmark = pytest.mark.anyio


@pytest.fixture
def anyio_backend():
    return "asyncio"


@pytest.fixture
async def client(tmp_path, monkeypatch):
    monkeypatch.setattr(store, "DATABASE", tmp_path / "test.sqlite3")
    await store.initialize()
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://test"
    ) as api:
        yield api


@pytest.mark.parametrize("method", ["POST", "PUT", "PATCH"])
async def test_echo(client, method):
    body = {"name": "Анна", "items": [None, True, 2.5, {"size": 1}]}
    response = await client.request(
        method,
        "/api/echo",
        json=body,
        headers={
            "User-Agent": "Test/1",
            "X-Lesson": "one",
            "Authorization": "Bearer secret",
            "Cookie": "secret=1",
        },
    )
    assert response.status_code == 200
    assert response.json() == {
        "method": method,
        "headers": {
            "user-agent": "Test/1",
            "content-type": "application/json",
            "x-lesson": "one",
            "authorization": "Bearer ***",
        },
        "body": body,
    }


async def test_query(client):
    response = await client.get("/api/echo", params={"age": 20})
    assert response.json()["query"] == {"age": "20"}


async def test_invalid_body(client):
    response = await client.post("/api/echo", content="bad")
    assert response.status_code == 415
    response = await client.post(
        "/api/echo", content='{"a":}', headers={"Content-Type": "application/json"}
    )
    assert response.status_code == 400
    assert "position" in response.json()


@pytest.mark.parametrize("body", ["", "NaN", "[Infinity]", "1e9999", r'"\ud800"'])
async def test_unsupported_json(client, body):
    response = await client.post(
        "/api/echo", content=body, headers={"Content-Type": "application/json"}
    )
    assert response.status_code == 400
    assert "detail" in response.json()


async def test_explicit_null(client):
    response = await client.post(
        "/api/echo", content="null", headers={"Content-Type": "application/json"}
    )
    assert response.status_code == 200
    assert response.json()["body"] is None


async def test_schema(client):
    user = {"name": "Анна", "age": 22, "isStudent": True, "skills": []}
    response = await client.post("/api/users", json=user)
    assert response.status_code == 201
    assert response.json()["user"] == user
    response = await client.post("/api/users", json={**user, "age": "22"})
    assert response.status_code == 422
    assert response.json()["errors"][0]["field"] == "body.age"


async def test_auth(client):
    for header in ("", "Basic wrong", "Bearer invalid"):
        response = await client.get("/api/profile", headers={"Authorization": header})
        assert response.status_code == 401
        assert response.headers["WWW-Authenticate"] == "Bearer"

    issued = await client.post("/api/token")
    assert issued.headers["cache-control"] == "no-store"
    headers = {"Authorization": "Bearer " + issued.json()["access_token"]}
    assert (await client.get("/api/profile", headers=headers)).status_code == 200
    assert (await client.delete("/api/token", headers=headers)).status_code == 200
    assert (await client.get("/api/profile", headers=headers)).status_code == 401


async def test_expired_token(client):
    token = (await client.post("/api/token")).json()["access_token"]
    auth.tokens[token] = time.monotonic() - 1
    response = await client.get(
        "/api/profile", headers={"Authorization": f"Bearer {token}"}
    )
    assert response.status_code == 401
    assert token not in auth.tokens


async def test_catalog(client):
    models = (await client.get("/api/tractors")).json()
    assert len(models) == 6
    result = await client.get("/api/tractors?min_power=100&max_power=200&sort=price")
    assert [row["id"] for row in result.json()] == [3, 2]
    assert (await client.get("/api/tractors/1")).json() == models[0]
    assert (await client.get("/api/tractors/999")).status_code == 404
    filtered = await client.get("/api/tractors", params={"brand": "Беларус"})
    assert filtered.json() == [models[0]]
    assert (await client.get("/api/tractors?sort=other")).status_code == 422


ORDER = {"tractor_id": 1, "name": "Анна", "phone": "+70000000000", "quantity": 2}


async def test_order_and_restart(client):
    assert (await client.post("/api/orders", json=ORDER)).status_code == 401
    token = (await client.post("/api/token")).json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}
    result = await client.post("/api/orders", headers=headers, json=ORDER)
    assert result.status_code == 201
    assert result.json() == {"id": 1, "tractor_id": 1, "quantity": 2, "total": 4700000}
    await client.delete("/api/token", headers=headers)
    revoked = await client.post("/api/orders", headers=headers, json=ORDER)
    assert revoked.status_code == 401
    await store.initialize()
    async with aiosqlite.connect(store.DATABASE) as db:
        assert await db.execute_fetchall(
            "SELECT name, phone, quantity, total FROM orders"
        ) == [("Анна", "+70000000000", 2, 4700000)]
    assert len((await client.get("/api/tractors")).json()) == 6


@pytest.mark.parametrize(
    "change,status",
    [
        ({"quantity": "2"}, 422),
        ({"quantity": 0}, 422),
        ({"total": 1}, 422),
        ({"phone": "----"}, 422),
        ({"name": "  "}, 422),
        ({"tractor_id": 999}, 404),
    ],
)
async def test_reject_bad_orders(client, change, status):
    token = (await client.post("/api/token")).json()["access_token"]
    result = await client.post(
        "/api/orders", headers={"Authorization": f"Bearer {token}"}, json=ORDER | change
    )
    assert result.status_code == status
    async with aiosqlite.connect(store.DATABASE) as db:
        assert not await db.execute_fetchall("SELECT * FROM orders")


async def test_compare_user_agents(client):
    result = await client.post("/api/user-agent", json={})
    assert "Chrome/124.0.0.0" in result.json()["python_to_echo"]["user-agent"]
    result = await client.post(
        "/api/user-agent",
        headers={"User-Agent": "Browser/9"},
        json={"User-Agent": "Tractor/1"},
    )
    assert result.json() == {
        "browser_to_api": {"user-agent": "Browser/9"},
        "python_to_echo": {"user-agent": "Tractor/1"},
    }
    for bad in ["Bad\r\nX-Test: value", "", "🚜"]:
        result = await client.post("/api/user-agent", json={"User-Agent": bad})
        assert result.status_code == 422
