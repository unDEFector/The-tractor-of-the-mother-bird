"""Временные токены для практики с заголовком Authorization."""
import secrets
import time
from typing import Annotated

from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

LIFETIME = 300
# Один процесс Uvicorn. Перезапуск сервера отзывает все токены.
tokens: dict[str, float] = {}
bearer = HTTPBearer(auto_error=False)


async def issue_token() -> dict:
    now = time.monotonic()
    for key, deadline in list(tokens.items()):
        if deadline <= now:
            del tokens[key]

    token = secrets.token_urlsafe(24)
    tokens[token] = now + LIFETIME
    return {"access_token": token, "token_type": "Bearer", "expires_in": LIFETIME}


async def require_token(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
) -> str:
    if credentials is None:
        reason = "Передайте заголовок Authorization в формате Bearer <токен>."
    else:
        token = credentials.credentials
        if tokens.get(token, 0) > time.monotonic():
            return token
        tokens.pop(token, None)
        reason = "Токен неверен, отозван или срок его действия истёк."

    raise HTTPException(401, reason, headers={"WWW-Authenticate": "Bearer"})


ValidToken = Annotated[str, Depends(require_token)]
