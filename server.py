#!/usr/bin/env python3
"""Local web server for GATE Practice Lab. Standard library only."""
import argparse
import functools
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HOST = "127.0.0.1"  # this device only
WEB_DIR = Path(__file__).resolve().parent / "web"


class Handler(SimpleHTTPRequestHandler):
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".html": "text/html; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".js": "text/javascript; charset=utf-8",
        ".json": "application/json; charset=utf-8",
    }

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


def make_server(port):
    handler = functools.partial(Handler, directory=str(WEB_DIR))
    return ThreadingHTTPServer((HOST, port), handler)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8000)
    args = parser.parse_args()
    try:
        server = make_server(args.port)
    except OSError as error:
        sys.exit(f"Cannot use port {args.port}: {error}. Try: python server.py --port 8001")
    print(f"GATE Practice Lab: http://{HOST}:{args.port}  (Ctrl+C to stop)")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
