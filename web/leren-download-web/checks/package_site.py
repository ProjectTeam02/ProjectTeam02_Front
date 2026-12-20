"""Cloudflare Pages용 정적 파일만 압축하고 내부 경로와 CRC를 검사한다."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import re

root = Path(__file__).resolve().parents[1]
site = root / "public"
main = {"index.html", "style.css", "app.js", "_headers"}
assets = re.compile(r"assets/(?:[a-zA-Z0-9_-]+\.(?:png|webp|svg|woff)|regions\.js|LICENSE_FONT)")
paths = sorted(p for p in site.rglob("*") if p.is_file())
names = {p.relative_to(site).as_posix() for p in paths}
for p in paths:
    name = p.relative_to(site).as_posix()
    if not p.resolve().is_relative_to(site) or (name not in main and not assets.fullmatch(name)):
        raise ValueError(f"공개 파일 목록을 확인하세요. {name}")
if not main.issubset(names):
    raise ValueError(f"필수 파일 누락 {main - names}")

# 팀 자료와 테스트 결과는 이 파일에 넣지 않는다.
target = root / "Leren-Cloudflare-Pages.zip"
with ZipFile(target, "w", ZIP_DEFLATED, compresslevel=9) as output:
    for p in paths:
        output.write(p, p.relative_to(site).as_posix())
with ZipFile(target) as output:
    if output.testzip() or set(output.namelist()) != names:
        raise ValueError("압축 검증에 실패했습니다.")
    print(target.name, len(names), "files", target.stat().st_size, "bytes")
