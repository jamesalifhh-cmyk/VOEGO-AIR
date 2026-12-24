#!/usr/bin/env python3
"""Quality checks for the VOEGO AIR static website and its SEO files."""
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit
import json
import sys
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
BASE_URL = "https://jamesalifhh-cmyk.github.io/VOEGO-AIR"
PUBLIC_PAGES = {
    "index.html", "destinos.html", "viagens.html", "ofertas.html",
    "digital.html", "guias.html", "sobre.html", "privacidade.html", "termos.html",
}
ROUTES = {
    "/": "index.html", "/inicio": "index.html", "/destinos": "destinos.html",
    "/viagens": "viagens.html", "/ofertas": "ofertas.html", "/digital": "digital.html",
    "/guias": "guias.html", "/sobre": "sobre.html", "/privacidade": "privacidade.html",
    "/termos": "termos.html", "/admin": "admin.html",
}
ERRORS = []


class PageParser(HTMLParser):
    def __init__(self, path):
        super().__init__(convert_charrefs=True)
        self.path = path
        self.ids = set()
        self.title_text = []
        self.in_title = False
        self.lang_seen = False
        self.links = []
        self.meta = {}
        self.canonicals = []
        self.jsonld = []
        self.in_jsonld = False
        self.jsonld_buffer = []
        self.images_without_alt = []
        self.links_without_noopener = []
        self.heading_levels = []
        self.main_landmark = False
        self.skip_link = False

    def handle_starttag(self, tag, attrs):
        attribute_names = [name.lower() for name, _ in attrs]
        seen_attributes = set()
        for name in attribute_names:
            if name in seen_attributes:
                ERRORS.append(f"{self.path}: duplicate '{name}' attribute on <{tag}>")
            seen_attributes.add(name)
        attrs = dict(attrs)
        if tag == "html" and attrs.get("lang"):
            self.lang_seen = True
        if tag == "main" and attrs.get("id") == "main-content":
            self.main_landmark = True
        if tag == "a" and attrs.get("href") == "#main-content" and "skip-link" in attrs.get("class", "").split():
            self.skip_link = True
        if tag == "img":
            if "alt" not in attrs:
                self.images_without_alt.append(attrs.get("src", "(sem src)"))
            if self.path in PUBLIC_PAGES:
                if not attrs.get("width") or not attrs.get("height"):
                    ERRORS.append(f"{self.path}: image missing intrinsic width/height ({attrs.get('src', '(sem src)')})")
                if attrs.get("decoding", "").lower() != "async":
                    ERRORS.append(f"{self.path}: image should use decoding=async ({attrs.get('src', '(sem src)')})")
        if tag in {f"h{level}" for level in range(1, 7)}:
            self.heading_levels.append(int(tag[1]))
        if tag == "a" and attrs.get("target", "").lower() == "_blank":
            if "noopener" not in attrs.get("rel", "").lower().split():
                self.links_without_noopener.append(attrs.get("href", "(sem href)"))
        if tag == "title":
            self.in_title = True
        if tag == "script" and attrs.get("type", "").lower() == "application/ld+json":
            self.in_jsonld = True
            self.jsonld_buffer = []
        if tag == "meta":
            key = (attrs.get("name") or attrs.get("property") or "").lower()
            if key and attrs.get("content"):
                self.meta[key] = attrs["content"].strip()
        if tag == "link" and "canonical" in attrs.get("rel", "").lower().split():
            self.canonicals.append(attrs.get("href", ""))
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
        if tag == "script" and self.in_jsonld:
            self.in_jsonld = False
            raw = "".join(self.jsonld_buffer).strip()
            if raw:
                try:
                    self.jsonld.append(json.loads(raw))
                except json.JSONDecodeError as exc:
                    ERRORS.append(f"{self.path}: invalid JSON-LD ({exc})")

    def handle_data(self, data):
        if self.in_title:
            self.title_text.append(data)
        if self.in_jsonld:
            self.jsonld_buffer.append(data)

    @property
    def title_seen(self):
        return bool("".join(self.title_text).strip())


def resolve_local(reference):
    parsed = urlsplit(reference)
    if parsed.scheme or parsed.netloc or not parsed.path:
        return None
    path = unquote(parsed.path)
    if path == "/VOEGO-AIR":
        path = "/"
    elif path.startswith("/VOEGO-AIR/"):
        path = path[len("/VOEGO-AIR"):]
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

# Responsive navigation checks for the main public pages.
NAV_PAGES = {
    "index.html", "destinos.html", "viagens.html", "ofertas.html",
    "digital.html", "guias.html", "sobre.html",
}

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
    if page.name in PUBLIC_PAGES or page.name == "404.html":
        if not parser.main_landmark:
            ERRORS.append(f"{page.name}: missing main landmark with id='main-content'")
        if not parser.skip_link:
            ERRORS.append(f"{page.name}: missing accessible skip link to #main-content")
    for image in parser.images_without_alt:
        ERRORS.append(f"{page.name}: image missing alt attribute ({image})")
    for reference in parser.links_without_noopener:
        ERRORS.append(f"{page.name}: target=_blank link missing rel=noopener ({reference})")
    if page.name in PUBLIC_PAGES:
        if parser.heading_levels.count(1) != 1:
            ERRORS.append(f"{page.name}: public page must contain exactly one h1 heading")
        for previous, current in zip(parser.heading_levels, parser.heading_levels[1:]):
            if current > previous + 1:
                ERRORS.append(f"{page.name}: heading hierarchy skips from h{previous} to h{current}")
    for reference in parser.links:
        target = resolve_local(reference)
        if target is not None and not target.exists():
            ERRORS.append(f"{page.name}: broken local reference '{reference}'")

    if page.name in NAV_PAGES:
        source = page.read_text(encoding="utf-8")
        if 'id="siteMenu"' not in source or 'aria-controls="siteNav"' not in source:
            ERRORS.append(f"{page.name}: accessible mobile navigation button is missing")
        if 'id="siteNav"' not in source or 'aria-expanded="false"' not in source:
            ERRORS.append(f"{page.name}: mobile navigation state or target is missing")
        if "siteMenu" not in source or "Escape" not in source:
            ERRORS.append(f"{page.name}: mobile navigation interaction or Escape handling is missing")

    if page.name in PUBLIC_PAGES:
        viewport = parser.meta.get("viewport")
        if not viewport or "width=device-width" not in viewport:
            ERRORS.append(f"{page.name}: missing responsive viewport metadata")
        description = parser.meta.get("description", "")
        if not 50 <= len(description) <= 160:
            ERRORS.append(f"{page.name}: meta description should contain 50 to 160 characters")
        required_meta = ("description", "og:title", "og:description", "og:url", "og:image", "twitter:card", "twitter:image")
        for key in required_meta:
            if not parser.meta.get(key):
                ERRORS.append(f"{page.name}: missing SEO metadata '{key}'")
        expected_canonical = f"{BASE_URL}/" if page.name == "index.html" else f"{BASE_URL}/{page.name}"
        if parser.canonicals != [expected_canonical]:
            ERRORS.append(f"{page.name}: expected one canonical URL '{expected_canonical}'")
        if not parser.jsonld:
            ERRORS.append(f"{page.name}: missing structured data (JSON-LD)")


admin_source = (ROOT / "admin.html").read_text(encoding="utf-8")
if "window.location.origin+window.location.pathname" not in admin_source:
    ERRORS.append("admin.html: password recovery must return to the current deployment origin and path")
if "voego-air.vercel.app/admin.html" in admin_source:
    ERRORS.append("admin.html: password recovery must not hardcode the Vercel fallback domain")
if "user?.app_metadata?.role!=='admin'" not in admin_source or "aalData.currentLevel!=='aal2'" not in admin_source:
    ERRORS.append("admin.html: administrative access must require admin role and aal2")
if "sb_publishable_" not in admin_source or "service_role" in admin_source:
    ERRORS.append("admin.html: browser must use a publishable key and never a service-role key")


homepage_search = (ROOT / "index.html").read_text(encoding="utf-8")
if 'role="search"' not in homepage_search or 'aria-label="Pesquisar viagens e serviços"' not in homepage_search:
    ERRORS.append("index.html: search form must expose an accessible search landmark and name")

# Homepage availability and privacy-consent regression checks.
if "maintenance-notice" in homepage_search or "ESTAMOS MELHORANDO A EXPERIÊNCIA" in homepage_search:
    ERRORS.append("index.html: obsolete maintenance notice must not be shown on the public homepage")
if "voego-maintenance" in homepage_search:
    ERRORS.append("index.html: full-screen maintenance overlay must not block public content")
if '<script async src="https://www.googletagmanager.com/gtag/js?id=' in homepage_search:
    ERRORS.append("index.html: Google Analytics must not load before explicit consent")
for required in (
    'id="privacyConsent"',
    'id="acceptAnalytics"',
    'id="rejectAnalytics"',
    "voego_analytics_consent",
    "if (preference === 'accepted') loadAnalytics();",
    "accept.addEventListener('click'",
    "reject.addEventListener('click'",
):
    if required not in homepage_search:
        ERRORS.append(f"index.html: privacy consent flow is missing required behavior ({required})")


config = ROOT / "vercel.json"
try:
    json.loads(config.read_text(encoding="utf-8"))
except Exception as exc:
    ERRORS.append(f"vercel.json: invalid JSON ({exc})")

sitemap = ROOT / "sitemap.xml"
try:
    tree = ET.parse(sitemap)
    namespace = {"sm": "http://www.sitemaps.org/schemas/sitemap/0.9"}
    sitemap_pages = set()
    for node in tree.findall(".//sm:loc", namespace):
        raw_url = (node.text or "").strip()
        url = urlsplit(raw_url)
        if url.scheme != "https" or url.hostname != "jamesalifhh-cmyk.github.io":
            ERRORS.append(f"sitemap.xml: unexpected URL '{raw_url}'")
            continue
        target = resolve_local(url.path)
        if target is not None and not target.exists():
            ERRORS.append(f"sitemap.xml: URL points to missing file '{raw_url}'")
        if target is not None:
            sitemap_pages.add(target.name)
    missing = PUBLIC_PAGES - sitemap_pages
    unexpected = sitemap_pages - PUBLIC_PAGES
    if missing:
        ERRORS.append(f"sitemap.xml: missing public pages: {', '.join(sorted(missing))}")
    if unexpected:
        ERRORS.append(f"sitemap.xml: contains non-public pages: {', '.join(sorted(unexpected))}")
except Exception as exc:
    ERRORS.append(f"sitemap.xml: invalid or missing XML ({exc})")

robots = ROOT / "robots.txt"
try:
    robots_text = robots.read_text(encoding="utf-8")
    if "Disallow: /admin" not in robots_text or "Disallow: /admin.html" not in robots_text:
        ERRORS.append("robots.txt: admin routes must be disallowed")
    if f"Sitemap: {BASE_URL}/sitemap.xml" not in robots_text:
        ERRORS.append("robots.txt: sitemap declaration is missing or incorrect")
except OSError as exc:
    ERRORS.append(f"robots.txt: cannot read file ({exc})")


# Progressive Web App (PWA) integrity checks
manifest_path = ROOT / "manifest.webmanifest"
manifest_data = None
try:
    manifest_data = json.loads(manifest_path.read_text(encoding="utf-8"))
except Exception as exc:
    ERRORS.append(f"manifest.webmanifest: invalid or missing JSON ({exc})")

if manifest_data is not None:
    for field in ("name", "short_name", "start_url", "scope", "display", "theme_color", "background_color"):
        if not manifest_data.get(field):
            ERRORS.append(f"manifest.webmanifest: required field '{field}' is missing")
    if manifest_data.get("display") not in ("standalone", "fullscreen", "minimal-ui"):
        ERRORS.append("manifest.webmanifest: display must support an app-like standalone experience")
    icons = manifest_data.get("icons")
    if not isinstance(icons, list) or not icons:
        ERRORS.append("manifest.webmanifest: at least one app icon is required")
    else:
        for icon in icons:
            source = icon.get("src") if isinstance(icon, dict) else None
            if not source:
                ERRORS.append("manifest.webmanifest: every icon must define src")
                continue
            icon_path = resolve_local(source)
            if icon_path is None or not icon_path.is_file():
                ERRORS.append(f"manifest.webmanifest: app icon does not exist ({source})")
            if not icon.get("type") or not icon.get("sizes"):
                ERRORS.append(f"manifest.webmanifest: icon '{source}' must define type and sizes")

homepage_path = ROOT / "index.html"
try:
    homepage_html = homepage_path.read_text(encoding="utf-8")
    if 'rel="manifest"' not in homepage_html or "manifest.webmanifest" not in homepage_html:
        ERRORS.append("index.html: PWA manifest link is missing")
    if "serviceWorker.register" not in homepage_html or "service-worker.js" not in homepage_html:
        ERRORS.append("index.html: service worker registration is missing")
except OSError as exc:
    ERRORS.append(f"index.html: cannot read PWA entry page ({exc})")

worker_path = ROOT / "service-worker.js"
try:
    worker_text = worker_path.read_text(encoding="utf-8")
    for required in ('addEventListener("install"', 'addEventListener("activate"', 'addEventListener("fetch"', "APP_FILES"):
        if required not in worker_text:
            ERRORS.append(f"service-worker.js: required PWA lifecycle feature is missing ({required})")
    for route in (
        "index.html", "destinos.html", "viagens.html", "ofertas.html",
        "digital.html", "guias.html", "sobre.html", "privacidade.html", "termos.html",
    ):
        if json.dumps(route) not in worker_text:
            ERRORS.append(f"service-worker.js: public page is missing from offline app shell ({route})")
    if 'const CACHE_NAME = "voego-air-shell-v5"' not in worker_text:
        ERRORS.append("service-worker.js: offline cache version must be updated when the app shell changes")
    if 'new URL("admin.html", self.registration.scope)' not in worker_text:
        ERRORS.append("service-worker.js: admin route must bypass offline caching")
    if "self.registration.scope" not in worker_text:
        ERRORS.append("service-worker.js: app shell must respect the deployment subpath")
except OSError as exc:
    ERRORS.append(f"service-worker.js: cannot read service worker ({exc})")

if ERRORS:
    print("VOEGO AIR validation failed:")
    for error in ERRORS:
        print(f" - {error}")
    sys.exit(1)

print(
    f"VOEGO AIR validation passed: {len(pages)} HTML pages, "
    f"{len(PUBLIC_PAGES)} SEO pages, accessibility landmarks, image alternatives, Vercel config, sitemap, robots.txt and PWA manifest/service worker checked."
)
