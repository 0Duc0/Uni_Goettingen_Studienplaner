#!/usr/bin/env python3
"""Create and verify a compact source backup without build/dependency caches."""
from pathlib import Path
import hashlib
import json
import os
import zipfile

root = Path(__file__).resolve().parents[1]
version = json.loads((root / "package.json").read_text())["version"]
destination = root / "release" / f"Studienplaner-{version}-source.zip"
destination.parent.mkdir(exist_ok=True)
excluded = {"node_modules", "dist", "tmp", "release", ".git", "__pycache__", ".venv", ".pytest_cache"}
files = []
for directory, directories, names in os.walk(root):
    relative = Path(directory).relative_to(root)
    directories[:] = [name for name in directories if name not in excluded and not (relative == Path("src-tauri") and name in {"target", "gen"}) and not (relative == Path("docs/regulations/history") and name == "pdf")]
    for name in names:
        path = Path(directory) / name
        if name in {".DS_Store", "SOURCE-MANIFEST.json"} or path.is_symlink() or (path.suffix.lower() == ".pdf" and Path("docs/regulations/history") in path.relative_to(root).parents):
            continue
        files.append(path)
release_notes = root / "release" / "README.md"
if release_notes.is_file():
    files.append(release_notes)
files.sort()
manifest = {"version": version, "externalSources": "Amtliche historische PDFs separat unter docs/regulations/history; Quellen, SHA-256 und reproduzierbarer Download im enthaltenen Inventar/Builder.", "files": {str(path.relative_to(root)): hashlib.sha256(path.read_bytes()).hexdigest() for path in files}}
temporary = destination.with_suffix(".zip.tmp")
with zipfile.ZipFile(temporary, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as archive:
    for path in files:
        archive.write(path, Path("Studienplaner-Native") / path.relative_to(root))
    archive.writestr("Studienplaner-Native/SOURCE-MANIFEST.json", json.dumps(manifest, ensure_ascii=False, indent=2))
with zipfile.ZipFile(temporary) as archive:
    if archive.testzip() is not None:
        raise RuntimeError("CRC-Prüfung des Quellarchivs fehlgeschlagen")
    for path in files:
        actual = hashlib.sha256(archive.read(str(Path("Studienplaner-Native") / path.relative_to(root)))).hexdigest()
        if actual != manifest["files"][str(path.relative_to(root))]:
            raise RuntimeError("Dateiabgleich fehlgeschlagen: " + str(path))
temporary.replace(destination)
digest = hashlib.sha256(destination.read_bytes()).hexdigest()
destination.with_suffix(".zip.sha256").write_text(f"{digest}  {destination.name}\n")
print(json.dumps({"file": str(destination), "files": len(files), "sizeBytes": destination.stat().st_size, "sha256": digest, "verified": True}))
