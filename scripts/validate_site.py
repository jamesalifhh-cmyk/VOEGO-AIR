#!/usr/bin/env python3
"""Lightweight quality checks for the static VOEGO AIR website."""
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit
import json
import sys
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
ROUTES = {
    "/": "index.html",
    "/inicio": "index.html",
    "/destinos": "destinos.html",
    "/viagens": "viagens.html",
    "/ofertas": "ofertas.html",
    "/digital": "digital.html",
    "/guias": "guias.html",
    "/sobre": "sobre.html",
    "/privacidade": "privacidade.html",
    "/termos": "termos.html",
    "/admin": "admin.html",
}
ERRORS = []

class PageParser(HTMLParser):
    def __init__(self, path):
        super().__init__(convert_charrefs=True)
        self.path = path
        self.ids = set()
        self.title_seen = False
        self.in_title = False
        self.title_text = []
        self.lang_seen = False
        self.links = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "html" and attrs.get("lang"):
            self.lang_seen = True
        if tag == "title":
            self.in_title = True
        if attrs.get("id"):
            value = attrs["id"]
            if value in self.ids:
                ERRORS.append(f"{self.path}: duplicate id '{value}'")
            self.ids.add(value)
        for key in ("href", "src"):
            value = attrs.get(key)
            if value:
                self.links.append(value)

    def handle_endtag(self, tag):
        if tag == "title":
            self.in_title = False
            self.title_seen = bool("".join(self.title_text).strip())

    def handle_data(self, data):
        if self.in_title:
            self.title_text.append(data)

def resolve_local(reference):
    parsed = urlsplit(reference)
    if parsed.scheme or parsed.netloc or not parsed.path:
        return None
    path = unquote(parsed.path)
    if path in ROUTES:
        return ROOT / ROUTES[path]
    candidate = ROOT / path.lstrip("/")
    if path.endswith("/"):
        candidate = candidate / "index.html"
    elif not Path(path).suffix:
        candidate = ROOT / (path.lstrip("/") + ".html")
    return candidate

pages = sorted(ROOT.glob("*.html"))
if not pages:
    ERRORS.append("No HTML pages found.")

for page in pages:
    parser = PageParser(page.name)
    try:
        parser.feed(page.read_text(encoding="utf-8"))
    except (UnicodeDecodeError, OSError) as exc:
        ERRORS.append(f"{page.name}: cannot read HTML ({exc})")
        continue
    if not parser.lang_seen:
        ERRORS.append(f"{page.name}: missing html lang attribute")
    if not parser.title_seen:
        ERRORS.append(f"{page.name}: missing or empty title")
    for reference in parser.links:
        target = resolve_local(reference)
        if target is not None and not target.exists():
            ERRORS.append(f"{page.name}: broken local reference '{reference}'")

config = ROOT / "vercel.json"
try:
    json.loads(config.read_text(encoding="utf-8"))
except Exception as exc:
    ERRORS.append(f"vercel.json: invalid JSON ({exc})")

sitemap = ROOT / "sitemap.xml"
try:
    tree = ET.parse(sitemap)
    namespace = {"sm": "http://www.sitemaps.org/schemas/sitemap/0.9"}
    for node in tree.findall(".//sm:loc", namespace):
        url = urlsplit((node.text or "").strip())
        if url.hostname != "voego-air.vercel.app":
            ERRORS.append(f"sitemap.xml: unexpected host in '{node.text}'")
            continue
        target = resolve_local(url.path)
        if target is not None and not target.exists():
            ERRORS.append(f"sitemap.xml: URL points to missing file '{node.text}'")
except Exception as exc:
    ERRORS.append(f"sitemap.xml: invalid or missing XML ({exc})")

if ERRORS:
    print("VOEGO AIR validation failed:")
    for error in ERRORS:
        print(f" - {error}")
    sys.exit(1)

print(f"VOEGO AIR validation passed: {len(pages)} HTML pages, Vercel JSON and sitemap checked.")
