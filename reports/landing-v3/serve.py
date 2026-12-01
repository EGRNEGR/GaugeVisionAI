"""Local preview for the static bundle. MP4 byte ranges keep film scrubbing seekable."""
import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import re
from pathlib import Path


class PreviewHandler(SimpleHTTPRequestHandler):
    def send_head(self):
        self.media_length = None
        name = Path(self.translate_path(self.path))
        request_range = self.headers.get("Range")
        if not request_range or name.suffix != ".mp4" or not name.is_file():
            return super().send_head()

        size = name.stat().st_size
        match = re.fullmatch(r"bytes=(\d*)-(\d*)", request_range)
        if not match or not any(match.groups()):
            return self.unsatisfiable_range(size)
        first, last = match.groups()
        if first:
            start = int(first)
            end = min(int(last), size - 1) if last else size - 1
        else:
            start = max(0, size - int(last))
            end = size - 1
        if start > end:
            return self.unsatisfiable_range(size)

        source = name.open("rb")
        source.seek(start)
        self.media_length = end - start + 1
        self.send_response(206)
        self.send_header("Content-Type", "video/mp4")
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
        self.send_header("Content-Length", str(self.media_length))
        self.end_headers()
        return source

    def unsatisfiable_range(self, size):
        self.send_response(416)
        self.send_header("Content-Range", f"bytes */{size}")
        self.send_header("Content-Length", "0")
        self.end_headers()
        return None

    def copyfile(self, source, outputfile):
        try:
            if self.media_length is None:
                return super().copyfile(source, outputfile)
            remaining = self.media_length
            while remaining:
                chunk = source.read(min(remaining, 64 * 1024))
                if not chunk:
                    break
                outputfile.write(chunk)
                remaining -= len(chunk)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            # Chromium cancels the previous media range when seeking to a new one.
            return


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8765)
    options = parser.parse_args()
    directory = Path(__file__).resolve().parent / "dist"
    if not (directory / "web" / "index.html").is_file():
        parser.error("build the journal first: node reports/landing-v3/build.mjs")
    bind = "127.0.0.1"
    with ThreadingHTTPServer((bind, options.port), partial(PreviewHandler, directory=directory)) as server:
        print(f"http://{bind}:{options.port}/web/")
        server.serve_forever()


if __name__ == "__main__":
    main()
