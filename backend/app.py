from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated, Any

import httpx
from fastapi import Body, Depends, FastAPI, HTTPException, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field

from . import auth, store


@asynccontextmanager
async def lifespan(app: FastAPI):
    await store.initialize()
    yield


app = FastAPI(
    title="АгроТрак",
    description="Каталог тракторов и учебные запросы",
    lifespan=lifespan,
)
app.include_router(store.router)


@app.get("/api/health")
async def health():
    return {"status": "ok"}


@app.post("/api/token")
async def create_token(response: Response):
    """Получить учебный токен без пароля. Срок действия указан в секундах."""
    response.headers["Cache-Control"] = "no-store"
    return await auth.issue_token()


@app.delete("/api/token")
async def revoke_token(token: auth.ValidToken):
    """Отозвать переданный токен."""
    auth.tokens.pop(token, None)
    return {"revoked": True}


@app.get("/api/profile")
async def profile(token: auth.ValidToken):
    """Доступен только с действующим Bearer-токеном."""
    return {"name": "Анна", "role": "student", "authenticated": True}


def visible_headers(request: Request) -> dict[str, str]:
    # Не выводим cookies и служебные заголовки, добавленные браузером.
    result = {}
    for key, value in request.headers.items():
        if key == "authorization":
            result[key] = "Bearer ***" if value.lower().startswith("bearer ") else "***"
        elif key in ("content-type", "user-agent") or (
            key.startswith("x-") and not key.startswith("x-forwarded-")
        ):
            result[key] = value
    return result


@app.get("/api/echo")
async def echo_query(request: Request):
    """GET передаёт параметры в адресе."""
    return {
        "method": request.method,
        "headers": visible_headers(request),
        "query": dict(request.query_params),
    }


async def require_json(request: Request):
    media_type = request.headers.get("content-type", "").split(";")[0].strip()
    if media_type.lower() != "application/json":
        raise HTTPException(
            415, "Для тела JSON задайте Content-Type: application/json."
        )
    if not await request.body():
        raise HTTPException(400, "Тело пустое. Введите JSON, например {} или null.")


DEMO_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/124.0.0.0 Safari/537.36"
    ),
}


class ClientHeaders(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    user_agent: str = Field(
        default=DEMO_HEADERS["User-Agent"],
        alias="User-Agent",
        pattern=r"^[ -~]+$",
        max_length=512,
    )


@app.post("/api/user-agent", dependencies=[Depends(require_json)])
async def compare_clients(request: Request, headers: ClientHeaders):
    """Передайте в JSON значение User-Agent для второго, внутреннего запроса."""
    # ASGITransport вызывает только наше приложение, без доступа к внешним адресам.
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://local"
    ) as client:
        response = await client.get(
            "/api/echo", headers=headers.model_dump(by_alias=True)
        )
    return {
        "browser_to_api": {"user-agent": request.headers.get("user-agent")},
        "python_to_echo": response.json()["headers"],
    }


@app.post("/api/echo", dependencies=[Depends(require_json)])
@app.put("/api/echo", dependencies=[Depends(require_json)])
@app.patch("/api/echo", dependencies=[Depends(require_json)])
async def echo(request: Request, body: Annotated[Any, Body()] = None):
    """Вернуть JSON, который прислал клиент, и выбранные заголовки."""
    try:
        return JSONResponse(
            {
                "method": request.method,
                "headers": visible_headers(request),
                "body": body,
            }
        )
    except ValueError as exc:
        # Парсер Python допускает NaN и Infinity, которые нельзя вернуть в JSON.
        raise HTTPException(400, "Недопустимое число или символ в JSON.") from exc


class User(BaseModel):
    model_config = ConfigDict(strict=True, extra="forbid")
    name: str = Field(min_length=1, max_length=80)
    age: int = Field(ge=0, le=120)
    isStudent: bool
    skills: list[str]


@app.post("/api/users", status_code=201, dependencies=[Depends(require_json)])
async def create_user(user: User):
    """Проверить структуру JSON. Данные не сохраняются."""
    # TODO 2. Добавь в ответ поле skills_count рядом с message и user.
    # Посчитай, сколько навыков прислал клиент. Подсказка: используй len()
    # и список user.skills. Для пустого списка должно получиться 0.
    return {"message": "Данные приняты", "user": user}


@app.exception_handler(RequestValidationError)
async def explain_validation_error(request: Request, error: RequestValidationError):
    errors = error.errors()
    if errors[0]["type"] == "json_invalid":
        return JSONResponse(
            {"detail": "Ошибка синтаксиса JSON.", "position": errors[0]["loc"][-1]},
            status_code=400,
        )
    return JSONResponse(
        {
            "detail": "Проверьте поля и типы данных запроса.",
            "errors": [
                {"field": ".".join(map(str, item["loc"])), "message": item["msg"]}
                for item in errors
            ],
        },
        status_code=422,
    )


# После npm run build один сервер отдаёт и API, и клиент React.
dist = Path(__file__).resolve().parents[1] / "frontend" / "dist"
if (dist / "index.html").is_file() and (dist / "assets").is_dir():
    app.mount("/assets", StaticFiles(directory=dist / "assets"), name="assets")

    @app.get("/", include_in_schema=False)
    async def index():
        return FileResponse(dist / "index.html")

    @app.get("/logo.svg", include_in_schema=False)
    async def logo():
        return FileResponse(dist / "logo.svg")
