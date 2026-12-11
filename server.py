#!/usr/bin/env python3
"""Local web server for GATE Practice Lab. Standard library only."""
import argparse
import functools
import json
import re
import sys
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote

HOST = "127.0.0.1"  # this device only
ROOT = Path(__file__).resolve().parent
WEB_DIR = ROOT / "web"
CATALOG = ROOT / "catalog" / "topics.json"
DEFAULT_DATABASE = ROOT.parent / "database"  # private data, outside Git
DIAGRAM_TYPES = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".svg": "image/svg+xml",
}
MAX_UPLOAD = 5 * 1024 * 1024  # bytes accepted by one POST
RECORD_ID = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,120}$")
# Folders of app-written records: one JSON file each, never overwritten.
RECORD_FOLDERS = {"/api/history": "history", "/api/reviews": "reviews"}


def read_bank(database):
    """Return the raw batch files. The checking happens in web/js/bank.js."""
    bank = database / "bank"
    diagrams = database / "diagrams"
    result = {"exists": bank.is_dir(), "batches": [], "diagrams": [], "ignored": []}
    if database.is_dir():
        result["ignored"] = sorted(
            p.name for p in database.iterdir() if p.is_file() and p.suffix.lower() == ".json")
    if bank.is_dir():
        for path in sorted(bank.iterdir()):
            if path.name.startswith("."):
                continue
            if not (path.is_file() and path.suffix.lower() == ".json"):
                result["ignored"].append(f"bank/{path.name}")
                continue
            try:
                batch = {"name": path.name, "text": path.read_text(encoding="utf-8-sig")}
            except (OSError, UnicodeError) as error:
                batch = {"name": path.name, "error": type(error).__name__}
            result["batches"].append(batch)
    if diagrams.is_dir():
        result["diagrams"] = sorted(
            p.relative_to(database).as_posix() for p in diagrams.rglob("*")
            if p.is_file() and p.suffix.lower() in DIAGRAM_TYPES)
    return result


def read_records(database, name):
    """Saved records (test history or answer reviews), in file name order.
    Damaged files are listed, not fatal."""
    folder = database / name
    result = {"records": [], "errors": []}
    if not folder.is_dir():
        return result
    for path in sorted(folder.glob("*.json")):
        try:
            result["records"].append(json.loads(path.read_text(encoding="utf-8")))
        except (OSError, UnicodeError, ValueError):
            result["errors"].append(path.name)
    return result


def compact(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def to_json(data):
    """Space-saving JSON. A bank batch gets one question per line, so it stays
    readable and editable per question; anything else is one compact line.
    Same layout as formatBatch in web/js/bank.js."""
    questions = data.get("questions") if isinstance(data, dict) else None
    if not (isinstance(questions, list) and questions):
        return compact(data) + "\n"
    head = "".join(f"{compact(k)}:{compact(v)}," for k, v in data.items() if k != "questions")
    return "{" + head + '"questions":[\n' + ",\n".join(map(compact, questions)) + "\n]}\n"


def write_new_file(folder, name, data):
    """Creates folder/name; never overwrites. Returns False if it already exists."""
    folder.mkdir(parents=True, exist_ok=True)
    try:
        with open(folder / name, "x", encoding="utf-8") as handle:
            handle.write(to_json(data))
    except FileExistsError:
        return False
    return True


class Handler(SimpleHTTPRequestHandler):
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".html": "text/html; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".js": "text/javascript; charset=utf-8",
        ".json": "application/json; charset=utf-8",
    }

    def __init__(self, *args, database, **kwargs):
        self.database = database  # set first: the base class serves in __init__
        super().__init__(*args, **kwargs)

    def local_request(self):
        # Stops other websites from reading your bank through a renamed address.
        port = self.server.server_address[1]
        if self.headers.get("Host") in (f"127.0.0.1:{port}", f"localhost:{port}"):
            return True
        self.send_error(403)
        return False

    def same_origin_write(self):
        # Another website open in the browser must not be able to write files.
        port = self.server.server_address[1]
        origin = self.headers.get("Origin")
        allowed = (f"http://127.0.0.1:{port}", f"http://localhost:{port}")
        content_type = self.headers.get("Content-Type", "").split(";")[0].strip()
        if (origin is not None and origin not in allowed) or content_type != "application/json" \
                or self.headers.get("Sec-Fetch-Site", "same-origin") not in ("same-origin", "none"):
            self.send_error(403)
            return False
        return True

    def send_json(self, body, status=200):
        if not isinstance(body, bytes):
            body = json.dumps(body, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def diagram_file(self, path):
        """The file for /diagrams/..., or None. Nothing outside database/diagrams."""
        folder = (self.database / "diagrams").resolve()
        relative = unquote(path[len("/diagrams/"):])
        if not relative or "\\" in relative or "\0" in relative:
            return None
        try:
            target = (folder / relative).resolve()
        except (OSError, ValueError):
            return None
        if not target.is_relative_to(folder) or target.suffix.lower() not in DIAGRAM_TYPES:
            return None
        return target if target.is_file() else None

    def serve_diagram(self, path, head=False):
        target = self.diagram_file(path)
        if target is None:
            self.send_error(404)
            return
        data = target.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", DIAGRAM_TYPES[target.suffix.lower()])
        self.send_header("Content-Length", str(len(data)))
        if target.suffix.lower() == ".svg":
            # An SVG opened directly must not run scripts as this app.
            self.send_header("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; sandbox")
        self.end_headers()
        if not head:
            self.wfile.write(data)

    def do_GET(self):
        if not self.local_request():
            return
        path = self.path.split("?", 1)[0]
        try:
            if path == "/api/bank":
                self.send_json(read_bank(self.database))
            elif path in RECORD_FOLDERS:
                self.send_json(read_records(self.database, RECORD_FOLDERS[path]))
            elif path == "/catalog/topics.json":
                self.send_json(CATALOG.read_bytes())
            elif path.startswith("/diagrams/"):
                self.serve_diagram(path)
            else:
                super().do_GET()
        except PermissionError:
            self.send_error(500, "No permission to read the files")

    def do_HEAD(self):
        if not self.local_request():
            return
        path = self.path.split("?", 1)[0]
        if path.startswith("/diagrams/"):
            self.serve_diagram(path, head=True)
        else:
            super().do_HEAD()

    def read_body(self):
        try:
            length = int(self.headers.get("Content-Length", ""))
        except ValueError:
            length = -1
        if not 0 < length <= MAX_UPLOAD:
            self.send_error(413 if length > MAX_UPLOAD else 411)
            return None
        try:
            return json.loads(self.rfile.read(length).decode("utf-8"))
        except (UnicodeError, ValueError):
            self.send_error(400, "Body must be JSON")
            return None

    def do_POST(self):
        if not (self.local_request() and self.same_origin_write()):
            return
        path = self.path.split("?", 1)[0]
        if path not in RECORD_FOLDERS and path != "/api/bank/batch":
            self.send_error(404)
            return
        body = self.read_body()
        if body is None:
            return
        try:
            if path in RECORD_FOLDERS:
                self.save_record(RECORD_FOLDERS[path], body)
            else:
                self.save_batch(body)
        except PermissionError:
            self.send_error(500, "No permission to write the files")

    def save_record(self, folder, record):
        record_id = record.get("id") if isinstance(record, dict) else None
        if not (isinstance(record_id, str) and RECORD_ID.match(record_id)):
            self.send_error(400, "A record needs a simple id")
            return
        created = write_new_file(self.database / folder, f"{record_id}.json", record)
        self.send_json({"saved": True, "existed": not created})

    def save_batch(self, batch):
        # Full checks happen in web/js/bank.js before the app sends a batch.
        if not isinstance(batch, dict):
            batch = {}
        questions = batch.get("questions")
        if batch.get("schemaVersion") != 1 or not isinstance(questions, list) or not questions:
            self.send_error(400, "Expected a schemaVersion 1 batch with questions")
            return
        stamp = time.strftime("%Y-%m-%d-%H%M%S")
        folder = self.database / "bank"
        for n in range(1, 100):
            name = f"{stamp}-online{'' if n == 1 else f'-{n}'}.json"
            if write_new_file(folder, name, batch):
                self.send_json({"saved": True, "name": name})
                return
        self.send_error(409, "Could not find a free file name")

    def end_headers(self):
        # Never cache, so an applied patch shows up on the next reload.
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        super().end_headers()

    def list_directory(self, path):
        self.send_error(404)
        return None

    def log_message(self, format, *args):
        pass  # keep the Termux screen quiet


def make_server(port, database=DEFAULT_DATABASE):
    handler = functools.partial(Handler, directory=str(WEB_DIR), database=Path(database))
    return ThreadingHTTPServer((HOST, port), handler)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--database", type=Path, default=DEFAULT_DATABASE,
                        help="private data folder (default: ../database)")
    args = parser.parse_args()
    try:
        server = make_server(args.port, args.database)
    except OSError as error:
        sys.exit(f"Cannot use port {args.port}: {error}. Try: python server.py --port 8001")
    print(f"GATE Practice Lab: http://{HOST}:{args.port}  (Ctrl+C to stop)")
    print(f"Question bank folder: {args.database / 'bank'}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
