"""Package the browser simulator for a static host, without publishing it."""

import json
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile


ROOT = Path(__file__).resolve().parents[1]
MANIFEST = "web/engine-files.json"
OUTPUT = ROOT / "dist" / "quidditch-cup.zip"


def build(output=OUTPUT):
    """Keep the same relative URLs as a checkout, even under a project subpath."""
    engine_files = json.loads((ROOT / MANIFEST).read_text(encoding="utf-8"))
    files = {MANIFEST, "web/index.html", "web/assets/flags/LICENSE.txt", *engine_files}
    for pattern in ("web/js/*.js", "web/css/*.css", "web/assets/**/*.svg"):
        files.update(path.relative_to(ROOT).as_posix() for path in ROOT.glob(pattern))

    for name in files:
        source = (ROOT / name).resolve(strict=True)
        if source.relative_to(ROOT).as_posix() != name or not source.is_file():
            raise ValueError(f"Invalid web package path: {name}")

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
        for name in sorted(files):
            archive.write(ROOT / name, name)
    return output


if __name__ == "__main__":
    print(build())
