"""Build the complete Yuewei Zotero extension, including its six themes."""
import argparse
import hashlib
import io
import json
from pathlib import Path
from zipfile import ZIP_STORED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
RUNTIME = (
    "bootstrap.js", "manifest.json", "THIRD_PARTY_NOTICES.md",
    "locale/zh-CN/yuewei.ftl", "locale/en-US/yuewei.ftl",
    "content/app.js", "content/core.js", "content/dock.js", "content/figure-position.js", "content/icon.svg",
    "content/markdown.js", "content/model-picker.js", "content/obsidian.js", "content/panel.css", "content/assets/yuewei-cover.svg",
    "content/panel.js", "content/preferences.js", "content/preferences.xhtml",
    "content/record-windows.ps1", "content/sources.js", "content/themes.js",
    "content/theme-default.js", "content/vendor/katex.min.js",
    "content/vendor/markdown-it.min.js", "content/voice.js",
    "content/voice-windows.js", "content/voice-test.wav",
)
CHARACTERS = ("asuka", "shinji", "rei", "spider", "strange")
BINARY = {".webp", ".wav"}


def read_file(root, name):
    path = root / name
    if not path.resolve().is_relative_to(root.resolve()) or not path.is_file():
        raise ValueError(f"Missing or external source file: {name}")
    data = path.read_bytes()
    if path.suffix not in BINARY:
        data = data.decode("utf-8").replace("\r\n", "\n").encode("utf-8")
    return data


def get_version(root=ROOT):
    manifest = json.loads(read_file(root, "src/manifest.json"))
    package = json.loads(read_file(root, "package.json"))
    if manifest["version"] != package["version"]:
        raise ValueError("package.json and manifest.json must have the same version")
    return manifest["version"]


def runtime_files(edition, root=ROOT):
    files = {name: read_file(root / "src", name) for name in RUNTIME}
    files["LICENSE"] = read_file(root, "LICENSE")
    files["PRIVACY.md"] = read_file(root, "PRIVACY.md")
    if edition not in ("full", "public"):
        raise ValueError(f"Unknown edition: {edition}")
    flag = "true" if edition == "full" else "false"
    files["content/theme-default.js"] = (
        "(function (global) {\n  'use strict';\n"
        f"  global.YueweiBuild = Object.freeze({{ characters: {flag} }});\n"
        "})(this);\n"
    ).encode()
    if edition == "full":
        files["ARTWORK.md"] = read_file(root, "ARTWORK.md")
        files["content/character-themes.js"] = read_file(root / "src", "content/character-themes.js")
        for character in CHARACTERS:
            name = f"content/assets/characters/{character}.webp"
            data = read_file(root / "src", name)
            if data[:4] != b"RIFF" or data[8:12] != b"WEBP" or len(data) < 24:
                raise ValueError(f"Invalid WebP: {name}")
            files[name] = data
    return files


def archive_bytes(files):
    target = io.BytesIO()
    # Stored entries avoid cross-platform differences between zlib versions.
    with ZipFile(target, "w") as bundle:
        for name, data in sorted(files.items()):
            info = ZipInfo(name, date_time=(1980, 1, 1, 0, 0, 0))
            info.compress_type = ZIP_STORED
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            bundle.writestr(info, data)
    return target.getvalue()


def xpi_name(edition, version):
    prefix = "yuewei-public" if edition == "public" else "yuewei"
    return f"{prefix}-{version}.xpi"


def checksum(name, data):
    return f"{hashlib.sha256(data).hexdigest()}  {name}\n"


def build(edition, output, root=ROOT):
    name = xpi_name(edition, get_version(root))
    data = archive_bytes(runtime_files(edition, root))
    output.mkdir(parents=True, exist_ok=True)
    (output / name).write_bytes(data)
    (output / (name + ".sha256")).write_bytes(checksum(name, data).encode("ascii"))
    print(f"{name}  ({len(data):,} bytes)")
    return output / name


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--edition", choices=("public", "full", "all"), default="full")
    parser.add_argument("--output", type=Path, default=ROOT / "dist")
    args = parser.parse_args()
    try:
        for selected in (("public", "full") if args.edition == "all" else (args.edition,)):
            build(selected, args.output)
    except (ValueError, OSError) as error:
        parser.exit(1, f"Build failed: {error}\n")
