"""Package only reviewed sources. Never include local samples or credentials."""
import hashlib
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parent
FILES = ("index.html", "app.js", "style.css", "icon.svg", "subjects.svg", "leren_mage.png", "_worker.js")
bundle = ROOT / "Leren-Admin-Live.zip"
with ZipFile(bundle, "w") as archive:
    for name in FILES:
        data = (ROOT / "live" / name).read_bytes()
        if not data or b"@gmail.com" in data or b"BEGIN PRIVATE KEY" in data:
            raise ValueError(name)
        info = ZipInfo(name)
        info.create_system = 3
        info.external_attr = 0o100644 << 16
        archive.writestr(info, data, compress_type=ZIP_DEFLATED, compresslevel=9)
with ZipFile(bundle) as archive:
    assert tuple(archive.namelist()) == FILES and archive.testzip() is None
    for name in FILES:
        assert archive.read(name) == (ROOT / "live" / name).read_bytes()
print(bundle, bundle.stat().st_size, hashlib.sha256(bundle.read_bytes()).hexdigest())
