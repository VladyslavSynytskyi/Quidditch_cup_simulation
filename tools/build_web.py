"""Package the browser simulator for a static host, without publishing it."""

import hashlib
import json
import posixpath
import re
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile


ROOT = Path(__file__).resolve().parents[1]
MANIFEST = "web/engine-files.json"
OUTPUT = ROOT / "dist" / "quidditch-cup.zip"

# The page and styles use quoted relative URLs. Keep the checkout runnable
# directly, and replace its development versions only in the release archive.
PAGE_ASSET = re.compile(rb'((?:src|href)=")([^"?#]+\.(?:css|js|svg))(?:\?v=\d+)?(?=")')
STYLE_ASSET = re.compile(rb'(url\(")([^"?#]+\.svg)(?:\?v=\d+)?(?="\))')


def read_source(name):
    source = (ROOT / name).resolve(strict=True)
    if source.relative_to(ROOT).as_posix() != name or not source.is_file():
        raise ValueError(f"Invalid web package path: {name}")
    return source.read_bytes()


def release_files():
    """Include the page dependencies and the files loaded dynamically at runtime."""
    names = {MANIFEST, "web/index.html", "web/js/worker.js", "web/js/engine.js",
             "web/assets/flags/LICENSE.txt", "web/assets/neutral.svg"}
    names.update(json.loads((ROOT / MANIFEST).read_text(encoding="utf-8")))
    for folder in ("flags", "houses"):
        names.update(path.relative_to(ROOT).as_posix()
                     for path in (ROOT / "web/assets" / folder).glob("*.svg"))
    for _, url in PAGE_ASSET.findall(read_source("web/index.html")):
        name = "web/" + url.decode()
        names.add(name)
        if name.endswith(".css"):
            for _, asset in STYLE_ASSET.findall(read_source(name)):
                names.add(posixpath.normpath(posixpath.join(posixpath.dirname(name), asset.decode())))

    files = {}
    digest = hashlib.sha256()
    for name in sorted(names):
        files[name] = read_source(name)
        digest.update(name.encode())
        digest.update(files[name])

    version = b"?v=" + digest.hexdigest()[:16].encode()

    versioned = rb'\1\2' + version
    files["web/index.html"] = PAGE_ASSET.sub(versioned, files["web/index.html"])
    for name in files:
        if name.endswith(".css"):
            files[name] = STYLE_ASSET.sub(versioned, files[name])
    for name in ("web/js/app.js", "web/js/worker.js"):
        files[name] = re.sub(rb'(?<=\.js)\?v=\d+', version, files[name])
    return files


def build(output=OUTPUT):
    """Keep the same relative URLs as a checkout, even under a project subpath."""
    files = release_files()
    output.parent.mkdir(parents=True, exist_ok=True)
    with ZipFile(output, "w", compression=ZIP_DEFLATED) as archive:
        # GitHub Pages must serve engine/__init__.py verbatim.
        archive.writestr(".nojekyll", "")
        archive.writestr("index.html", (
            '<!doctype html><html lang="en"><meta charset="utf-8">'
            '<title>Quidditch Cup Simulator</title>'
            '<meta http-equiv="refresh" content="0;url=./web/">'
            '<a href="./web/">Open Quidditch Cup Simulator</a></html>\n'
        ))
        for name, contents in files.items():
            archive.writestr(name, contents)
    return output


if __name__ == "__main__":
    print(build())
