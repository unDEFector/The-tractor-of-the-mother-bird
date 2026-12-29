"""Запуск учебного сервера из корня проекта через uv run main.py."""

import uvicorn

from backend.app import app

if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=8000)
