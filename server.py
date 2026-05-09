#!/usr/bin/env python3
import argparse
import base64
import cgi
import contextlib
import hashlib
import hmac
import http.cookies
import http.server
import json
import mimetypes
import os
import posixpath
import secrets
import shutil
import socket
import subprocess
import tempfile
import queue
import threading
import time
import urllib.parse
import zipfile
from pathlib import Path


APP_DIR = Path(__file__).resolve().parent
STATIC_DIR = APP_DIR / "static"
DEFAULT_ROOT = "/mnt/seagate20tb"
DEFAULT_PORT = 8765
SESSION_SECONDS = 60 * 60 * 24 * 30
TEXT_PREVIEW_BYTES = 1024 * 1024
COPY_BUFFER_BYTES = 1024 * 1024
FOLDER_SIZE_WORKER_COUNT = 3

ROOT = Path(os.environ.get("DRIVEWEB_ROOT", DEFAULT_ROOT)).resolve()
CONFIG_PATH = Path(
    os.environ.get("DRIVEWEB_CONFIG", str(Path.home() / ".config" / "drive-web" / "config.json"))
)

FOLDER_SIZE_CACHE = {}
FOLDER_SIZE_QUEUE = queue.Queue()
FOLDER_SIZE_LOCK = threading.Lock()
FOLDER_SIZE_WORKER_STARTED = False


class ApiError(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status
        self.message = message


def now():
    return int(time.time())


def b64(data):
    return base64.urlsafe_b64encode(data).decode("ascii").rstrip("=")


def unb64(data):
    padded = data + "=" * (-len(data) % 4)
    return base64.urlsafe_b64decode(padded.encode("ascii"))


def hash_password(password, salt=None, iterations=310000):
    salt = salt or secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iterations)
    return f"pbkdf2_sha256${iterations}${b64(salt)}${b64(digest)}"


def verify_password(password, encoded):
    try:
        algorithm, iteration_text, salt_text, digest_text = encoded.split("$", 3)
        if algorithm != "pbkdf2_sha256":
            return False
        iterations = int(iteration_text)
        expected = unb64(digest_text)
        actual = hashlib.pbkdf2_hmac(
            "sha256", password.encode("utf-8"), unb64(salt_text), iterations
        )
        return hmac.compare_digest(actual, expected)
    except Exception:
        return False


def load_config():
    if not CONFIG_PATH.exists():
        password = secrets.token_urlsafe(18)
        create_config("davis", password, overwrite=False)
        print(f"drive-web generated credentials: username=davis password={password}", flush=True)

    with CONFIG_PATH.open("r", encoding="utf-8") as fh:
        data = json.load(fh)
    if "session_secret" not in data:
        data["session_secret"] = secrets.token_urlsafe(48)
        write_config(data)
    return data


def write_config(data):
    CONFIG_PATH.parent.mkdir(parents=True, exist_ok=True)
    tmp = CONFIG_PATH.with_suffix(".tmp")
    with tmp.open("w", encoding="utf-8") as fh:
        json.dump(data, fh, indent=2)
        fh.write("\n")
    os.chmod(tmp, 0o600)
    tmp.replace(CONFIG_PATH)


def create_config(username, password, overwrite=False):
    if CONFIG_PATH.exists() and not overwrite:
        return False
    CONFIG_PATH.parent.mkdir(parents=True, exist_ok=True)
    data = {
        "username": username,
        "password_hash": hash_password(password),
        "session_secret": secrets.token_urlsafe(48),
        "created_at": now(),
    }
    write_config(data)
    return True


def create_session_token(username):
    payload = {
        "u": username,
        "e": now() + SESSION_SECONDS,
    }
    payload_text = json.dumps(payload, separators=(",", ":"))
    encoded_payload = b64(payload_text.encode("utf-8"))
    signature = hmac.new(
        CONFIG["session_secret"].encode("utf-8"),
        encoded_payload.encode("ascii"),
        hashlib.sha256,
    ).hexdigest()
    return f"{encoded_payload}.{signature}"


def verify_session_token(token):
    try:
        encoded_payload, signature = token.split(".", 1)
    except ValueError:
        return None
    expected = hmac.new(
        CONFIG["session_secret"].encode("utf-8"),
        encoded_payload.encode("ascii"),
        hashlib.sha256,
    ).hexdigest()
    if not hmac.compare_digest(signature, expected):
        return None
    try:
        payload = json.loads(unb64(encoded_payload).decode("utf-8"))
    except Exception:
        return None
    username = payload.get("u")
    expires = int(payload.get("e", 0))
    if username != CONFIG["username"] or expires < now():
        return None
    return username


CONFIG = None


def clean_rel_path(value):
    if value is None or value == "":
        value = "/"
    value = str(value).replace("\\", "/")
    normalized = posixpath.normpath("/" + value.lstrip("/"))
    if normalized in ("/.", "."):
        normalized = "/"
    return normalized


def resolve_drive_path(value, must_exist=False):
    rel = clean_rel_path(value)
    full = (ROOT / rel.lstrip("/")).resolve(strict=False)
    try:
        full.relative_to(ROOT)
    except ValueError:
        raise ApiError(400, "Path is outside the drive")
    if must_exist and not full.exists():
        raise ApiError(404, "Path does not exist")
    return rel, full


def rel_from_full(path):
    path = path.resolve(strict=False)
    if path == ROOT:
        return "/"
    return "/" + path.relative_to(ROOT).as_posix()


def validate_name(name):
    name = str(name or "").strip()
    if not name or name in (".", "..") or "/" in name or "\\" in name:
        raise ApiError(400, "Invalid name")
    return name


def get_cached_folder_size(rel):
    with FOLDER_SIZE_LOCK:
        cached = FOLDER_SIZE_CACHE.get(rel)
        return dict(cached) if cached else {"status": "unknown", "size": None}


def clear_folder_size_cache():
    with FOLDER_SIZE_LOCK:
        FOLDER_SIZE_CACHE.clear()


def ensure_folder_size_worker():
    global FOLDER_SIZE_WORKER_STARTED
    should_start = False
    with FOLDER_SIZE_LOCK:
        if not FOLDER_SIZE_WORKER_STARTED:
            FOLDER_SIZE_WORKER_STARTED = True
            should_start = True
    if should_start:
        for index in range(FOLDER_SIZE_WORKER_COUNT):
            worker = threading.Thread(
                target=folder_size_worker,
                name=f"folder-size-worker-{index + 1}",
                daemon=True,
            )
            worker.start()


def schedule_folder_size(rel, full):
    with FOLDER_SIZE_LOCK:
        cached = FOLDER_SIZE_CACHE.get(rel)
        if cached and cached.get("status") in {"ready", "pending"}:
            return dict(cached)
        FOLDER_SIZE_CACHE[rel] = {"status": "pending", "size": None, "scannedAt": None}
    ensure_folder_size_worker()
    FOLDER_SIZE_QUEUE.put((rel, str(full)))
    return {"status": "pending", "size": None, "scannedAt": None}


def folder_size_worker():
    while True:
        rel, full_text = FOLDER_SIZE_QUEUE.get()
        try:
            size = compute_folder_size(Path(full_text))
            payload = {"status": "ready", "size": size, "scannedAt": now()}
        except Exception as exc:
            payload = {
                "status": "error",
                "size": None,
                "error": str(exc) or exc.__class__.__name__,
                "scannedAt": now(),
            }
        with FOLDER_SIZE_LOCK:
            FOLDER_SIZE_CACHE[rel] = payload
        FOLDER_SIZE_QUEUE.task_done()


def compute_folder_size(folder):
    try:
        result = subprocess.run(
            ["du", "-sb", str(folder)],
            check=True,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            text=True,
        )
        return int(result.stdout.split(maxsplit=1)[0])
    except Exception:
        pass

    total = 0
    stack = [folder]
    while stack:
        current = stack.pop()
        try:
            with os.scandir(current) as scan:
                for item in scan:
                    try:
                        stat_result = item.stat(follow_symlinks=False)
                    except OSError:
                        continue
                    try:
                        if item.is_dir(follow_symlinks=False):
                            stack.append(Path(item.path))
                        else:
                            total += stat_result.st_size
                    except OSError:
                        continue
        except OSError:
            continue
    return total


def guess_kind(path, is_dir):
    if is_dir:
        return "folder"
    mime, _ = mimetypes.guess_type(path.name)
    suffix = path.suffix.lower()
    if mime:
        if mime.startswith("image/"):
            return "image"
        if mime.startswith("video/"):
            return "video"
        if mime.startswith("audio/"):
            return "audio"
        if mime == "application/pdf":
            return "pdf"
        if mime.startswith("text/"):
            return "text"
    if suffix in {".txt", ".md", ".json", ".csv", ".log", ".yaml", ".yml", ".xml", ".ini"}:
        return "text"
    if suffix in {".zip", ".tar", ".gz", ".tgz", ".7z", ".rar"}:
        return "archive"
    if suffix in {".doc", ".docx", ".pages", ".rtf", ".odt"}:
        return "document"
    if suffix in {".xls", ".xlsx", ".numbers", ".ods"}:
        return "spreadsheet"
    if suffix in {".ppt", ".pptx", ".key", ".odp"}:
        return "presentation"
    if suffix in {".py", ".js", ".ts", ".tsx", ".jsx", ".css", ".html", ".sh", ".sql"}:
        return "code"
    return "file"


def entry_payload(path):
    try:
        stat_result = path.stat()
    except OSError:
        stat_result = path.lstat()
    is_dir = path.is_dir()
    mime, _ = mimetypes.guess_type(path.name)
    rel = rel_from_full(path)
    folder_size = get_cached_folder_size(rel) if is_dir else None
    return {
        "name": path.name,
        "path": rel,
        "isDir": is_dir,
        "size": folder_size.get("size") if is_dir else stat_result.st_size,
        "sizeStatus": folder_size.get("status") if is_dir else "ready",
        "modified": int(stat_result.st_mtime),
        "kind": guess_kind(path, is_dir),
        "mime": mime or "application/octet-stream",
    }


def content_disposition(filename, inline=False):
    disposition = "inline" if inline else "attachment"
    fallback = "".join(ch if ch.isalnum() or ch in "._- " else "_" for ch in filename).strip()
    fallback = fallback or "download"
    quoted = urllib.parse.quote(filename)
    return f"{disposition}; filename=\"{fallback}\"; filename*=UTF-8''{quoted}"


class DriveWebHandler(http.server.BaseHTTPRequestHandler):
    server_version = "DriveWeb/1.0"

    def log_message(self, fmt, *args):
        print(
            f"{self.address_string()} - - [{self.log_date_time_string()}] {fmt % args}",
            flush=True,
        )

    def do_GET(self):
        self.dispatch()

    def do_HEAD(self):
        self.dispatch(head=True)

    def do_POST(self):
        self.dispatch()

    def dispatch(self, head=False):
        try:
            parsed = urllib.parse.urlparse(self.path)
            if parsed.path.startswith("/api/"):
                self.dispatch_api(parsed, head=head)
            else:
                self.serve_static(parsed.path, head=head)
        except ApiError as exc:
            self.send_json({"error": exc.message}, status=exc.status, head=head)
        except BrokenPipeError:
            pass
        except Exception as exc:
            self.log_message("Unhandled error: %r", exc)
            self.send_json({"error": "Internal server error"}, status=500, head=head)

    def query(self, parsed):
        return urllib.parse.parse_qs(parsed.query, keep_blank_values=True)

    def send_headers(self, status, headers, length=None):
        self.send_response(status)
        for key, value in headers.items():
            self.send_header(key, value)
        if length is not None:
            self.send_header("Content-Length", str(length))
        self.end_headers()

    def send_json(self, payload, status=200, headers=None, head=False):
        body = json.dumps(payload, separators=(",", ":")).encode("utf-8")
        merged = {"Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store"}
        if headers:
            merged.update(headers)
        self.send_headers(status, merged, len(body))
        if not head:
            self.wfile.write(body)

    def send_text(self, text, status=200, headers=None, head=False):
        body = text.encode("utf-8")
        merged = {"Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store"}
        if headers:
            merged.update(headers)
        self.send_headers(status, merged, len(body))
        if not head:
            self.wfile.write(body)

    def read_json(self):
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            raise ApiError(400, "Invalid content length")
        if length > 10 * 1024 * 1024:
            raise ApiError(413, "Request body is too large")
        raw = self.rfile.read(length)
        if not raw:
            return {}
        try:
            return json.loads(raw.decode("utf-8"))
        except json.JSONDecodeError:
            raise ApiError(400, "Invalid JSON")

    def authenticated_user(self):
        cookie_header = self.headers.get("Cookie", "")
        if not cookie_header:
            return None
        cookies = http.cookies.SimpleCookie(cookie_header)
        morsel = cookies.get("driveweb_session")
        if not morsel:
            return None
        return verify_session_token(morsel.value)

    def require_auth(self):
        user = self.authenticated_user()
        if not user:
            raise ApiError(401, "Not authenticated")
        return user

    def dispatch_api(self, parsed, head=False):
        path = parsed.path
        if path == "/api/login" and self.command == "POST":
            self.login()
            return

        self.require_auth()

        if path == "/api/logout" and self.command == "POST":
            self.logout()
        elif path == "/api/me" and self.command == "GET":
            self.send_json({"username": CONFIG["username"]}, head=head)
        elif path == "/api/health" and self.command == "GET":
            self.health(head=head)
        elif path == "/api/list" and self.command == "GET":
            self.list_dir(parsed, head=head)
        elif path == "/api/sizes" and self.command == "POST":
            self.folder_sizes()
        elif path == "/api/text" and self.command == "GET":
            self.text_preview(parsed, head=head)
        elif path == "/api/raw" and self.command == "GET":
            self.raw_file(parsed, head=head)
        elif path == "/api/download" and self.command == "GET":
            self.download(parsed, head=head)
        elif path == "/api/zip" and self.command == "POST":
            self.zip_selection(head=head)
        elif path == "/api/mkdir" and self.command == "POST":
            self.mkdir()
        elif path == "/api/rename" and self.command == "POST":
            self.rename()
        elif path == "/api/move" and self.command == "POST":
            self.move_paths()
        elif path == "/api/delete" and self.command == "POST":
            self.delete_paths()
        elif path == "/api/upload" and self.command == "POST":
            self.upload(parsed)
        else:
            raise ApiError(404, "Endpoint not found")

    def login(self):
        payload = self.read_json()
        username = str(payload.get("username", ""))
        password = str(payload.get("password", ""))
        if username != CONFIG["username"] or not verify_password(password, CONFIG["password_hash"]):
            raise ApiError(401, "Invalid username or password")
        token = create_session_token(username)
        cookie = (
            f"driveweb_session={token}; Path=/; HttpOnly; SameSite=Lax; "
            f"Max-Age={SESSION_SECONDS}"
        )
        self.send_json({"ok": True, "username": username}, headers={"Set-Cookie": cookie})

    def logout(self):
        self.send_json(
            {"ok": True},
            headers={"Set-Cookie": "driveweb_session=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax"},
        )

    def health(self, head=False):
        usage = shutil.disk_usage(ROOT)
        self.send_json(
            {
                "root": str(ROOT),
                "mounted": os.path.ismount(ROOT),
                "hostname": socket.gethostname(),
                "usage": {
                    "total": usage.total,
                    "used": usage.used,
                    "free": usage.free,
                },
            },
            head=head,
        )

    def list_dir(self, parsed, head=False):
        params = self.query(parsed)
        rel, full = resolve_drive_path(params.get("path", ["/"])[0], must_exist=True)
        if not full.is_dir():
            raise ApiError(400, "Path is not a folder")

        entries = []
        try:
            with os.scandir(full) as scan:
                for item in scan:
                    entries.append(entry_payload(Path(item.path)))
        except PermissionError:
            raise ApiError(403, "Permission denied")

        entries.sort(key=lambda item: (not item["isDir"], item["name"].lower()))
        parent = None if rel == "/" else posixpath.dirname(rel.rstrip("/")) or "/"
        self.send_json({"path": rel, "parent": parent, "entries": entries}, head=head)

    def folder_sizes(self):
        payload = self.read_json()
        paths = payload.get("paths", [])
        if not isinstance(paths, list):
            raise ApiError(400, "Expected a list of paths")
        if len(paths) > 200:
            raise ApiError(400, "Too many folders requested")

        sizes = {}
        for raw_path in paths:
            rel, full = resolve_drive_path(raw_path, must_exist=True)
            if not full.is_dir():
                continue
            sizes[rel] = schedule_folder_size(rel, full)
        self.send_json({"sizes": sizes})

    def text_preview(self, parsed, head=False):
        params = self.query(parsed)
        _, full = resolve_drive_path(params.get("path", [""])[0], must_exist=True)
        if full.is_dir():
            raise ApiError(400, "Cannot preview a folder as text")
        with full.open("rb") as fh:
            data = fh.read(TEXT_PREVIEW_BYTES + 1)
        truncated = len(data) > TEXT_PREVIEW_BYTES
        data = data[:TEXT_PREVIEW_BYTES]
        try:
            text = data.decode("utf-8")
            encoding = "utf-8"
        except UnicodeDecodeError:
            text = data.decode("latin-1", errors="replace")
            encoding = "latin-1"
        self.send_json({"text": text, "truncated": truncated, "encoding": encoding}, head=head)

    def raw_file(self, parsed, head=False):
        params = self.query(parsed)
        _, full = resolve_drive_path(params.get("path", [""])[0], must_exist=True)
        if full.is_dir():
            raise ApiError(400, "Cannot open a folder as a file")
        self.send_file(full, inline=True, support_range=True, head=head)

    def download(self, parsed, head=False):
        params = self.query(parsed)
        _, full = resolve_drive_path(params.get("path", [""])[0], must_exist=True)
        if full.is_dir():
            archive = self.make_zip([full], "drive-download")
            self.send_file(
                archive,
                download_name=f"{full.name or 'drive'}.zip",
                cleanup=True,
                head=head,
            )
        else:
            self.send_file(full, download_name=full.name, head=head)

    def zip_selection(self, head=False):
        payload = self.read_json()
        paths = payload.get("paths", [])
        if not isinstance(paths, list) or not paths:
            raise ApiError(400, "No files selected")
        resolved = []
        for raw_path in paths:
            rel, full = resolve_drive_path(raw_path, must_exist=True)
            if rel == "/":
                raise ApiError(400, "Cannot zip the drive root")
            resolved.append(full)
        archive = self.make_zip(resolved, "drive-selection")
        self.send_file(archive, download_name="drive-selection.zip", cleanup=True, head=head)

    def mkdir(self):
        payload = self.read_json()
        _, parent = resolve_drive_path(payload.get("path", "/"), must_exist=True)
        if not parent.is_dir():
            raise ApiError(400, "Destination is not a folder")
        name = validate_name(payload.get("name"))
        target = parent / name
        if target.exists():
            raise ApiError(409, "A file or folder with that name already exists")
        target.mkdir()
        clear_folder_size_cache()
        self.send_json({"ok": True, "entry": entry_payload(target)})

    def rename(self):
        payload = self.read_json()
        rel, source = resolve_drive_path(payload.get("path"), must_exist=True)
        if rel == "/":
            raise ApiError(400, "Cannot rename the drive root")
        new_name = validate_name(payload.get("newName"))
        target = source.parent / new_name
        _, resolved_target = resolve_drive_path(rel_from_full(target), must_exist=False)
        if resolved_target.exists():
            raise ApiError(409, "A file or folder with that name already exists")
        source.rename(resolved_target)
        clear_folder_size_cache()
        self.send_json({"ok": True, "entry": entry_payload(resolved_target)})

    def move_paths(self):
        payload = self.read_json()
        paths = payload.get("paths", [])
        destination_raw = payload.get("destination", "/")
        if not isinstance(paths, list) or not paths:
            raise ApiError(400, "No files selected")
        _, destination = resolve_drive_path(destination_raw, must_exist=True)
        if not destination.is_dir():
            raise ApiError(400, "Destination is not a folder")

        moved = []
        sources = []
        for raw_path in paths:
            rel, source = resolve_drive_path(raw_path, must_exist=True)
            if rel == "/":
                raise ApiError(400, "Cannot move the drive root")
            target = destination / source.name
            _, resolved_target = resolve_drive_path(rel_from_full(target), must_exist=False)
            if resolved_target.exists():
                raise ApiError(409, f"{source.name} already exists in the destination")
            if source.is_dir():
                try:
                    destination.resolve().relative_to(source.resolve())
                    raise ApiError(400, "Cannot move a folder into itself")
                except ValueError:
                    pass
            sources.append((source, resolved_target))

        for source, target in sources:
            shutil.move(str(source), str(target))
            moved.append(entry_payload(target))
        clear_folder_size_cache()
        self.send_json({"ok": True, "entries": moved})

    def delete_paths(self):
        payload = self.read_json()
        paths = payload.get("paths", [])
        if not isinstance(paths, list) or not paths:
            raise ApiError(400, "No files selected")
        removed = []
        for raw_path in paths:
            rel, full = resolve_drive_path(raw_path, must_exist=True)
            if rel == "/":
                raise ApiError(400, "Cannot delete the drive root")
            if full.is_dir():
                shutil.rmtree(full)
            else:
                full.unlink()
            removed.append(rel)
        clear_folder_size_cache()
        self.send_json({"ok": True, "removed": removed})

    def upload(self, parsed):
        params = self.query(parsed)
        _, destination = resolve_drive_path(params.get("path", ["/"])[0], must_exist=True)
        if not destination.is_dir():
            raise ApiError(400, "Destination is not a folder")
        overwrite = params.get("overwrite", ["0"])[0] == "1"
        content_type = self.headers.get("Content-Type", "")
        ctype, _ = cgi.parse_header(content_type)
        if ctype != "multipart/form-data":
            raise ApiError(400, "Expected multipart form data")
        form = cgi.FieldStorage(
            fp=self.rfile,
            headers=self.headers,
            environ={
                "REQUEST_METHOD": "POST",
                "CONTENT_TYPE": content_type,
                "CONTENT_LENGTH": self.headers.get("Content-Length", "0"),
            },
            keep_blank_values=True,
        )
        fields = form["files"] if "files" in form else []
        if not isinstance(fields, list):
            fields = [fields]
        saved = []
        for item in fields:
            if not getattr(item, "filename", None):
                continue
            name = validate_name(Path(item.filename).name)
            target = destination / name
            _, resolved_target = resolve_drive_path(rel_from_full(target), must_exist=False)
            if resolved_target.exists() and not overwrite:
                raise ApiError(409, f"{name} already exists")
            with resolved_target.open("wb") as out:
                shutil.copyfileobj(item.file, out, COPY_BUFFER_BYTES)
            saved.append(entry_payload(resolved_target))
        if not saved:
            raise ApiError(400, "No files were uploaded")
        clear_folder_size_cache()
        self.send_json({"ok": True, "entries": saved})

    def make_zip(self, paths, prefix):
        temp = tempfile.NamedTemporaryFile(prefix=f"{prefix}-", suffix=".zip", delete=False)
        temp_path = Path(temp.name)
        temp.close()
        try:
            with zipfile.ZipFile(temp_path, "w", compression=zipfile.ZIP_DEFLATED, allowZip64=True) as archive:
                for path in paths:
                    if path.is_dir():
                        root_name = path.name or "drive"
                        for dirpath, _, filenames in os.walk(path):
                            dirpath = Path(dirpath)
                            for filename in filenames:
                                file_path = dirpath / filename
                                arcname = Path(root_name) / file_path.relative_to(path)
                                archive.write(file_path, arcname.as_posix())
                    else:
                        archive.write(path, path.name)
        except Exception:
            with contextlib.suppress(FileNotFoundError):
                temp_path.unlink()
            raise
        return temp_path

    def send_file(
        self,
        path,
        download_name=None,
        inline=False,
        support_range=False,
        cleanup=False,
        head=False,
    ):
        path = Path(path)
        file_size = path.stat().st_size
        mime = mimetypes.guess_type(download_name or path.name)[0] or "application/octet-stream"
        headers = {
            "Content-Type": mime,
            "Accept-Ranges": "bytes" if support_range else "none",
            "Cache-Control": "private, max-age=300",
            "Content-Disposition": content_disposition(download_name or path.name, inline=inline),
        }
        status = 200
        start = 0
        end = file_size - 1

        if support_range and self.headers.get("Range"):
            start, end = self.parse_range(self.headers.get("Range"), file_size)
            status = 206
            headers["Content-Range"] = f"bytes {start}-{end}/{file_size}"

        length = max(0, end - start + 1)
        self.send_headers(status, headers, length)
        if head:
            if cleanup:
                with contextlib.suppress(FileNotFoundError):
                    path.unlink()
            return

        try:
            with path.open("rb") as fh:
                fh.seek(start)
                remaining = length
                while remaining:
                    chunk = fh.read(min(COPY_BUFFER_BYTES, remaining))
                    if not chunk:
                        break
                    self.wfile.write(chunk)
                    remaining -= len(chunk)
        finally:
            if cleanup:
                with contextlib.suppress(FileNotFoundError):
                    path.unlink()

    def parse_range(self, header, file_size):
        if not header.startswith("bytes=") or "," in header:
            raise ApiError(416, "Unsupported range")
        start_text, _, end_text = header[6:].partition("-")
        if start_text == "":
            suffix = int(end_text)
            start = max(0, file_size - suffix)
            end = file_size - 1
        else:
            start = int(start_text)
            end = int(end_text) if end_text else file_size - 1
        if start < 0 or end < start or start >= file_size:
            raise ApiError(416, "Range not satisfiable")
        return start, min(end, file_size - 1)

    def serve_static(self, request_path, head=False):
        if request_path in ("", "/"):
            request_path = "/index.html"
        rel = posixpath.normpath("/" + urllib.parse.unquote(request_path).lstrip("/"))
        full = (STATIC_DIR / rel.lstrip("/")).resolve(strict=False)
        try:
            full.relative_to(STATIC_DIR.resolve())
        except ValueError:
            raise ApiError(404, "Not found")
        if not full.exists() or full.is_dir():
            full = STATIC_DIR / "index.html"
        mime = mimetypes.guess_type(full.name)[0] or "application/octet-stream"
        data = full.read_bytes()
        self.send_headers(
            200,
            {
                "Content-Type": mime,
                "Cache-Control": "no-cache",
            },
            len(data),
        )
        if not head:
            self.wfile.write(data)


class ThreadingHTTPServer(http.server.ThreadingHTTPServer):
    daemon_threads = True


def run_server(host, port):
    global CONFIG
    CONFIG = load_config()
    if not ROOT.exists():
        raise SystemExit(f"Drive root does not exist: {ROOT}")
    server = ThreadingHTTPServer((host, port), DriveWebHandler)
    print(f"drive-web serving {ROOT} at http://{host}:{port}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


def main():
    parser = argparse.ArgumentParser(description="Drive Web file manager")
    parser.add_argument("--host", default=os.environ.get("DRIVEWEB_HOST", "127.0.0.1"))
    parser.add_argument("--port", type=int, default=int(os.environ.get("DRIVEWEB_PORT", DEFAULT_PORT)))
    parser.add_argument("--init-config", action="store_true")
    parser.add_argument("--reset-password", action="store_true")
    parser.add_argument("--username", default=os.environ.get("DRIVEWEB_USER", "davis"))
    args = parser.parse_args()

    if args.init_config or args.reset_password:
        password = secrets.token_urlsafe(18)
        created = create_config(args.username, password, overwrite=args.reset_password)
        if created:
            print(f"username={args.username}")
            print(f"password={password}")
            print(f"config={CONFIG_PATH}")
        else:
            print(f"config already exists at {CONFIG_PATH}")
        return

    run_server(args.host, args.port)


if __name__ == "__main__":
    main()
