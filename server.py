#!/usr/bin/env python3
"""Local web server for GATE Practice Lab. Standard library only."""
import argparse
import functools
import json
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HOST = "127.0.0.1"  # this device only
ROOT = Path(__file__).resolve().parent
WEB_DIR = ROOT / "web"
CATALOG = ROOT / "catalog" / "topics.json"
DEFAULT_DATABASE = ROOT.parent / "database"  # private data, outside Git
DIAGRAM_TYPES = {".png", ".jpg", ".jpeg", ".webp", ".svg"}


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

    def send_json(self, body):
        self.send_response(200)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if not self.local_request():
            return
        path = self.path.split("?", 1)[0]
        try:
            if path == "/api/bank":
                self.send_json(json.dumps(read_bank(self.database)).encode("utf-8"))
            elif path == "/catalog/topics.json":
                self.send_json(CATALOG.read_bytes())
            else:
                super().do_GET()
        except PermissionError:
            self.send_error(500, "No permission to read the files")

    def do_HEAD(self):
        if self.local_request():
            super().do_HEAD()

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
