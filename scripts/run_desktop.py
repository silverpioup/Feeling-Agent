"""Run the app with one process per GPU and an optional local browser."""
import argparse
import threading
import time
import webbrowser

import httpx
import uvicorn

from backend.config import settings


def running(url):
    try:
        result = httpx.get(url + "api/config", timeout=1.3, trust_env=False)
        config = result.json()
        return (
            result.status_code == 200 and config.get("local") == settings.local_mode
            and config.get("demo_mode") == settings.demo_mode
            and config.get("tts_engine") and config.get("asr_engine")
        )
    except (httpx.HTTPError, ValueError, AttributeError):
        return False


def open_local(url):
    for _ in range(40):
        if running(url):
            webbrowser.open(url)
            return
        time.sleep(.32)


def main():
    options = argparse.ArgumentParser()
    options.add_argument("--host", default="127.0.0.1")
    options.add_argument("--port", type=int, default=8000)
    options.add_argument("--open", action="store_true")
    options.add_argument("--reload", action="store_true")
    args = options.parse_args()
    if args.open and args.host in ("127.0.0.1", "localhost"):
        url = f"http://{args.host}:{args.port}/"
        if running(url):
            webbrowser.open(url)
            return
        threading.Thread(target=open_local, args=(url,), daemon=True).start()
    uvicorn.run("backend.main:app", host=args.host, port=args.port,
                reload=args.reload, reload_dirs=["backend"] if args.reload else None,
                access_log=False)


if __name__ == "__main__":
    main()
