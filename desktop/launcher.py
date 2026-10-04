from __future__ import annotations

import os
import shutil
import socket
import subprocess
import sys
import threading
import time
import tkinter as tk
import traceback
from tkinter import ttk
import urllib.request
import webbrowser
from pathlib import Path


APP_NAME = "IDCore Studio"
PREFERRED_PORT = 4173
_runtime_root: Path | None = None


def write_startup_log(message: str) -> None:
    if _runtime_root is None:
        return
    log_path = _runtime_root / "logs" / "desktop-startup.log"
    log_path.parent.mkdir(parents=True, exist_ok=True)
    timestamp = time.strftime("%Y-%m-%d %H:%M:%S")
    with log_path.open("a", encoding="utf-8") as handle:
        handle.write(f"[{timestamp}] {message}\n")


def resolve_bundle_root() -> Path:
    frozen_bundle = getattr(sys, "_MEIPASS", None)
    if frozen_bundle:
        return Path(frozen_bundle).resolve()
    return Path(__file__).resolve().parents[1]


def resolve_runtime_root() -> Path:
    local_app_data = os.getenv("LOCALAPPDATA")
    if local_app_data:
        return Path(local_app_data) / APP_NAME
    return Path.home() / f".{APP_NAME.lower().replace(' ', '-')}"


def provision_cloud_config(bundle_root: Path, runtime_root: Path) -> None:
    runtime_config = runtime_root / "cloud-sync.env"
    install_root = Path(sys.executable).resolve().parent if getattr(sys, "frozen", False) else bundle_root
    candidates = (install_root / "cloud-sync.env", bundle_root / "configs" / "cloud-sync.env")

    if not runtime_config.exists():
        source = next((path for path in candidates if path.exists()), None)
        if source:
            shutil.copy2(source, runtime_config)

    if runtime_config.exists():
        os.environ.setdefault("IDCORE_SHARED_ENV_FILE", str(runtime_config))


def pick_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        try:
            sock.bind(("127.0.0.1", PREFERRED_PORT))
            return PREFERRED_PORT
        except OSError:
            pass
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


def wait_for_backend(url: str, timeout_seconds: float = 20.0) -> None:
    deadline = time.time() + timeout_seconds
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=1.5) as response:
                if response.status == 200:
                    return
        except Exception:
            time.sleep(0.25)
    raise RuntimeError("IDCore Studio backend did not start in time.")


def open_app_window(url: str) -> None:
    candidates = [
        Path(os.getenv("PROGRAMFILES(X86)", "")) / "Microsoft" / "Edge" / "Application" / "msedge.exe",
        Path(os.getenv("PROGRAMFILES", "")) / "Microsoft" / "Edge" / "Application" / "msedge.exe",
        Path(os.getenv("LOCALAPPDATA", "")) / "Microsoft" / "Edge" / "Application" / "msedge.exe",
        Path(os.getenv("PROGRAMFILES", "")) / "Google" / "Chrome" / "Application" / "chrome.exe",
        Path(os.getenv("PROGRAMFILES(X86)", "")) / "Google" / "Chrome" / "Application" / "chrome.exe",
        Path(os.getenv("LOCALAPPDATA", "")) / "Google" / "Chrome" / "Application" / "chrome.exe",
    ]
    browser = next((path for path in candidates if path.is_file()), None)
    if browser:
        subprocess.Popen([str(browser), f"--app={url}", "--start-maximized"])
        return
    webbrowser.open(url)


def main() -> None:
    global _runtime_root
    bundle_root = resolve_bundle_root()
    runtime_root = resolve_runtime_root()
    _runtime_root = runtime_root
    runtime_root.mkdir(parents=True, exist_ok=True)
    write_startup_log(f"Starting frozen={getattr(sys, 'frozen', False)} bundle={bundle_root}")

    os.environ.setdefault("IDCORE_BUNDLE_ROOT", str(bundle_root))
    os.environ.setdefault("IDCORE_RUNTIME_ROOT", str(runtime_root))
    provision_cloud_config(bundle_root, runtime_root)
    write_startup_log("Runtime folders and cloud configuration are ready")

    backend_path = bundle_root / "backend"
    if str(backend_path) not in sys.path:
        sys.path.insert(0, str(backend_path))

    frontend_dist = bundle_root / "frontend" / "dist" / "index.html"
    if not frontend_dist.exists():
        raise SystemExit("Frontend build not found. Run `npm run build` in `frontend` before launching the desktop app.")

    write_startup_log("Importing application services")
    import uvicorn
    from app.main import app
    write_startup_log("Application services imported")

    port = pick_port()
    app_url = f"http://127.0.0.1:{port}"
    config = uvicorn.Config(
        app=app,
        host="127.0.0.1",
        port=port,
        log_config=None,
        access_log=False,
        lifespan="off" if os.getenv("IDCORE_SMOKE_TEST") == "1" else "auto",
    )
    server = uvicorn.Server(config)
    server_thread = threading.Thread(target=server.run, daemon=True)
    server_thread.start()

    wait_for_backend(f"{app_url}/api/health")
    (runtime_root / "app-url.txt").write_text(app_url, encoding="utf-8")
    write_startup_log(f"Local API ready at {app_url}")

    if os.getenv("IDCORE_SMOKE_TEST") == "1":
        for path in ("/", "/setup", "/portraits", "/api/portraits/templates", "/api/records/students"):
            with urllib.request.urlopen(f"{app_url}{path}", timeout=15) as response:
                if response.status != 200 or response.headers.get("WWW-Authenticate"):
                    raise RuntimeError(f"Anonymous packaged check failed: {path}")
            write_startup_log(f"Anonymous packaged check passed: {path}")
        server.should_exit = True
        server_thread.join(timeout=10)
        write_startup_log("Packaged smoke test completed")
        return

    if os.getenv("IDCORE_SKIP_BROWSER") != "1":
        open_app_window(app_url)

    root = tk.Tk()
    root.title(APP_NAME)
    root.geometry("500x240")
    root.minsize(460, 220)
    root.configure(bg="#F5F7FB")

    shell = ttk.Frame(root, padding=24)
    shell.pack(fill="both", expand=True)

    ttk.Label(shell, text="IDCore Studio", font=("Segoe UI", 18, "bold")).pack(anchor="w")
    ttk.Label(shell, text="The local app is running. Your browser should open automatically.", font=("Segoe UI", 10)).pack(anchor="w", pady=(8, 4))
    ttk.Label(shell, text=app_url, font=("Consolas", 10)).pack(anchor="w", pady=(0, 16))

    button_row = ttk.Frame(shell)
    button_row.pack(anchor="w", pady=(0, 16))

    ttk.Button(button_row, text="Open IDCore Studio", command=lambda: open_app_window(app_url)).pack(side="left")
    ttk.Button(button_row, text="Open Outputs Folder", command=lambda: os.startfile(str(runtime_root / "outputs"))).pack(side="left", padx=(12, 0))

    ttk.Label(
        shell,
        text="Close this window when you want to stop the local server.",
        font=("Segoe UI", 10),
    ).pack(anchor="w")

    courtesy = ttk.Label(
        shell,
        text="Courtesy of Robokorda Africa | made with green love Rusununguko ZIMFEP High School",
        font=("Segoe UI", 9),
        wraplength=430,
        justify="left",
    )
    courtesy.pack(anchor="w", pady=(18, 0))

    def close_app() -> None:
        server.should_exit = True
        root.destroy()

    root.protocol("WM_DELETE_WINDOW", close_app)
    root.mainloop()


if __name__ == "__main__":
    try:
        main()
    except Exception:
        write_startup_log("Fatal startup error:\n" + traceback.format_exc())
        raise
