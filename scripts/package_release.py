"""Prepare the full source archive and verified GitHub Release assets."""
import argparse
import hashlib
import io
import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path
from zipfile import ZipFile

sys.dont_write_bytecode = True
from build import CHARACTERS, ROOT, RUNTIME, archive_bytes, build, checksum, get_version, read_file, runtime_files

TESTS = ("tests/core.test.cjs", "tests/themes.test.cjs", "tests/chat-key.test.cjs",
         "tests/source-links.test.cjs", "tests/source-context.test.cjs", "tests/update-policy.test.cjs",
         "tests/obsidian.test.cjs", "tests/figure-position.test.cjs", "tests/source-navigation.test.cjs")

REPOSITORY = (
    ".gitattributes", ".gitignore", ".github/workflows/ci.yml", "package.json",
    "CHANGELOG.md", "LICENSE", "PRIVACY.md", "docs/RELEASING.md",
    "README.md", "README.en.md", "docs/screens/reading-public.webp", "docs/releases/v0.2.0.md", "docs/releases/v0.2.1.md",
    "docs/releases/v0.2.2.md",
    "scripts/build.py", "scripts/package_release.py", *TESTS,
    "tests/mock-api.cjs", "tests/prepare-native-smoke.py",
    "tests/native-smoke-bootstrap.js", "tests/native-restart-bootstrap.js",
)


def source_files(runtime, version):
    files = {name: read_file(ROOT, name) for name in REPOSITORY}
    for name, data in runtime.items():
        if name not in ("LICENSE", "PRIVACY.md", "ARTWORK.md"):
            files["src/" + name] = data
    files["ARTWORK.md"] = runtime["ARTWORK.md"]
    for name in ("docs/screens/themes-full.webp", f"docs/releases/v{version}.md"):
        files[name] = read_file(ROOT, name)
    return files


def verify_source(files):
    sensitive = re.compile(
        rb"(?:(?<![\w])[A-Za-z]:(?:\\+|/(?!/))[\w.\x80-\xff-]+[\\/]|"
        rb"/(?:home|Users)/[^/\s]+/|"
        rb"(?:sk-(?:proj-)?|gh[pousr]_|github_pat_|AKIA)[A-Za-z0-9_-]{16,}|"
        rb"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----)", re.I,
    )
    for name, content in files.items():
        if name.endswith((".wav", ".webp")):
            continue
        if sensitive.search(content):
            raise ValueError(f"Possible personal path or credential in {name}")
    for path in re.findall(r"!\[[^\]]*\]\(([^)]+)\)", files.get("README.md", b"").decode("utf-8")):
        if path not in files:
            raise ValueError(f"README image missing from the source package: {path}")


def check_build_from_zip(source_zip, xpi):
    with tempfile.TemporaryDirectory(prefix="yuewei-full-") as directory:
        checkout = Path(directory)
        with ZipFile(io.BytesIO(source_zip)) as bundle:
            bundle.extractall(checkout)
        # Verify the same default command documented for someone cloning the project.
        subprocess.run([sys.executable, "scripts/build.py"], cwd=checkout, check=True)
        rebuilt = checkout / "dist" / xpi.name
        if xpi.read_bytes() != rebuilt.read_bytes():
            raise ValueError("Clean source rebuild differs from the full XPI")
        subprocess.run(["node", "--test", *TESTS], cwd=checkout, check=True)
        with ZipFile(rebuilt) as bundle:
            expected = set(RUNTIME) | {"LICENSE", "PRIVACY.md", "ARTWORK.md", "content/character-themes.js"}
            expected.update(f"content/assets/characters/{name}.webp" for name in CHARACTERS)
            if set(bundle.namelist()) != expected:
                raise ValueError("Unexpected full XPI layout")
            if bundle.testzip() is not None:
                raise ValueError("Corrupt full XPI")
            manifest = json.loads(bundle.read("manifest.json"))
            referenced = set(manifest.get("icons", {}).values())
            loader = bundle.read("bootstrap.js").decode("utf-8")
            modules = re.findall(r"""['"]([\w/-]+\.js)['"]""", loader)
            referenced.update("content/" + module for module in modules)
            css = bundle.read("content/panel.css").decode("utf-8")
            referenced.update("content/" + asset for asset in re.findall(r"chrome://yuewei/content/([\w./-]+)", css))
            missing = referenced - set(bundle.namelist())
            if missing:
                raise ValueError(f"Unpackaged resources referenced by full XPI: {sorted(missing)}")
            if b"characters: true" not in bundle.read("content/theme-default.js"):
                raise ValueError("Full XPI does not enable character themes")


def write_tree(destination, files):
    # Preserve the user's work and fail if a previously used folder contains extras.
    # Never include arbitrary files from an existing destination in a source ZIP.
    if destination.exists():
        existing = {p.relative_to(destination).as_posix() for p in destination.rglob("*") if p.is_file() or p.is_symlink()}
        extras = sorted(existing - files.keys())
        if extras:
            raise ValueError(f"Unexpected files in {destination.name}: {', '.join(extras[:4])}. Choose a fresh --output directory.")
    for name, data in files.items():
        path = destination / name
        if not path.resolve().is_relative_to(destination.resolve()):
            raise ValueError(f"Invalid output path: {name}")
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)


def update_manifest(xpi, data):
    with ZipFile(io.BytesIO(data)) as archive:
        manifest = json.loads(archive.read("manifest.json"))
    app = manifest["applications"]["zotero"]
    release_url = "https://github.com/Dartagnannn/zotero-yuewei/releases"
    if app["update_url"] != release_url + "/latest/download/updates.json":
        raise ValueError("XPI update_url must point to the published update manifest")
    version = manifest["version"]
    entry = {
        "version": version,
        "update_link": f"{release_url}/download/v{version}/{xpi.name}",
        "update_hash": "sha256:" + hashlib.sha256(data).hexdigest(),
        "applications": {"zotero": {key: app[key] for key in ("strict_min_version", "strict_max_version")}},
    }
    feed = {"addons": {app["id"]: {"updates": [entry]}}}
    return (json.dumps(feed, indent=2) + "\n").encode("utf-8")


def prepare(output, export_tree=None):
    version = get_version()
    files = source_files(runtime_files("full"), version)
    verify_source(files)
    xpi = build("full", ROOT / "dist")
    source_name = f"yuewei-full-source-{version}.zip"
    source_zip = archive_bytes(files)
    check_build_from_zip(source_zip, xpi)
    xpi_bytes = xpi.read_bytes()
    updates = update_manifest(xpi, xpi_bytes)
    checks = checksum(xpi.name, xpi_bytes) + checksum("updates.json", updates)
    if export_tree is not None:
        write_tree(export_tree, files)
    write_tree(output / "full-assets", {xpi.name: xpi_bytes, "updates.json": updates, "SHA256SUMS.txt": checks.encode("ascii")})
    (output / source_name).write_bytes(source_zip)
    all_checks = checksum(source_name, source_zip) + checksum(xpi.name, xpi_bytes) + checksum("updates.json", updates)
    (output / "SHA256SUMS.txt").write_bytes(all_checks.encode("ascii"))
    print(f"Verified full source and XPI. Output: {output}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=ROOT / "release")
    parser.add_argument("--export-tree", type=Path, metavar="DIR", help="Also export a clean copy of the full source to DIR")
    parser.add_argument("--include-full", action="store_true", help=argparse.SUPPRESS)  # Accepted by older release commands.
    args = parser.parse_args()
    try:
        prepare(args.output, args.export_tree)
    except (ValueError, OSError, subprocess.CalledProcessError) as error:
        parser.exit(1, f"Release preparation failed: {error}\n")
