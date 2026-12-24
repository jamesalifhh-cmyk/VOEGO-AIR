#!/usr/bin/env python3
"""Validate the isolated VOEGO AIR 2.0 visual preview without deploying it."""
from html.parser import HTMLParser
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
PAGE = ROOT / "design-preview" / "index.html"
ERRORS = []

SUPABASE_TYPES = ROOT / "supabase" / "database.types.ts"
SUPABASE_README = ROOT / "supabase" / "README.md"
if not SUPABASE_TYPES.is_file():
    ERRORS.append("Missing generated Supabase database types")
else:
    schema_types = SUPABASE_TYPES.read_text(encoding="utf-8")
    for table in ("articles", "destinations", "newsletter_subscribers", "offers", "site_settings"):
        if f"      {table}: {{" not in schema_types:
            ERRORS.append(f"Supabase generated types are missing table '{table}'")
if not SUPABASE_README.is_file():
    ERRORS.append("Missing Supabase schema and migration provenance documentation")
else:
    supabase_readme = SUPABASE_README.read_text(encoding="utf-8")
    if "not reconstructed SQL migration files" not in supabase_readme:
        ERRORS.append("Supabase migration provenance must distinguish remote history from unavailable SQL files")

class Audit(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.ids, self.duplicate_ids, self.links, self.images, self.scripts = set(), [], [], [], []
        self.h1 = 0
        self.lang = self.title = self.main = self.skip = False
        self.search = self.menu = self.nav = self.robots = False
        self.destinations, self.categories = [], []
        self.label_for, self.controls = set(), []
        self.kind_options = set()
        self.current_select = None
        self.in_script = False
        self.script_buffer = []
    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if a.get("id"):
            if a["id"] in self.ids: self.duplicate_ids.append(a["id"])
            self.ids.add(a["id"])
        if tag == "html": self.lang = a.get("lang") == "pt-BR"
        if tag == "label" and a.get("for"): self.label_for.add(a["for"])
        if tag == "select": self.current_select = a.get("id")
        if tag == "option" and self.current_select == "kind" and a.get("value"): self.kind_options.add(a["value"])
        if tag in ("input", "select", "textarea") and a.get("id"): self.controls.append(a["id"])
        if tag == "title": self.title = True
        if tag == "h1": self.h1 += 1
        if tag == "main": self.main = a.get("id") == "main-content"
        if tag == "a" and a.get("href") == "#main-content" and "skip-link" in a.get("class", "").split(): self.skip = True
        if tag == "form" and a.get("role") == "search" and a.get("aria-label") == "Pesquisar viagens e serviços": self.search = True
        if tag == "button" and a.get("id") == "siteMenu" and a.get("aria-controls") == "siteNav" and a.get("aria-expanded") == "false": self.menu = True
        if tag == "nav" and a.get("id") == "siteNav": self.nav = True
        if tag == "meta" and a.get("name") == "robots" and a.get("content") == "noindex,nofollow": self.robots = True
        if tag == "img": self.images.append(a)
        if tag == "a" and a.get("href"):
            self.links.append(a["href"])
            classes = a.get("class", "").split()
            if "dest" in classes: self.destinations.append(a.get("data-destination", ""))
            if "category" in classes: self.categories.append(a.get("data-kind", ""))
        if tag == "script" and not a.get("src"): self.in_script, self.script_buffer = True, []
    def handle_endtag(self, tag):
        if tag == "select": self.current_select = None
        if tag == "script" and self.in_script:
            self.scripts.append("".join(self.script_buffer))
            self.in_script = False
    def handle_data(self, data):
        if self.in_script: self.script_buffer.append(data)

if not PAGE.is_file():
    ERRORS.append("Missing design-preview/index.html")
else:
    html = PAGE.read_text(encoding="utf-8")
    audit = Audit()
    audit.feed(html)
    checks = [
        (audit.lang, "html lang=pt-BR is required"),
        (audit.title, "document title is required"),
        (not audit.duplicate_ids, f"duplicate HTML ids are not allowed: {audit.duplicate_ids}"),
        (audit.h1 == 1, "exactly one h1 is required"),
        (audit.main, "main landmark #main-content is required"),
        (audit.skip, "accessible skip link is required"),
        (audit.search, "accessible travel search landmark is required"),
        (bool(audit.controls) and all(control in audit.label_for for control in audit.controls), "every search control must have an explicitly associated label"),
        (audit.menu, "accessible mobile menu control is required"),
        (audit.nav, "mobile navigation target is required"),
        (audit.robots, "preview must be noindex,nofollow"),
        (len(audit.destinations) == 5 and all(audit.destinations), "all five destination cards must provide a search destination"),
        (len(audit.categories) == 6 and all(audit.categories), "all six category cards must provide a search category"),
        (all(f'data-kind="{kind}"' in html for kind in ("flights", "stays", "experiences", "cars", "packages", "insurance")), "category cards must use values supported by the search selector"),
        (set(audit.categories).issubset(audit.kind_options), "every category card must map to an actual search selector option"),
        ('kind==="flights"||kind==="stays"||kind==="cars"' in html, "date range validation must only run for categories that collect dates"),
        ("dateStart.min=localDateString()" in html, "travel start dates must not allow past dates"),
        ("Escape" in html, "mobile menu must close with Escape"),
        (".dest[data-destination]" in html and ".category[data-kind]" in html, "destination and category cards must populate the search form"),
        ("https://www.google.com/travel/flights" in html and "https://www.google.com/travel/hotels" in html and "search.searchParams.set(\"q\",query)" in html, "flight and hotel searches must use encoded Google Travel URLs"),
        ('id="origin"' in html and 'id="dateStart"' in html and 'id="dateEnd"' in html and "updateSearchFields" in html, "flight origin and date fields must be conditionally validated"),
        ("Preços e disponibilidade devem ser confirmados" in html, "external search must disclose that prices and availability are unverified"),
        ('window.open(destination,"_blank","noopener,noreferrer")' in html, "external search must open with noopener and noreferrer"),
        ("required" in html and 'id="where"' in html, "destination must be required before search"),
        ('@supabase/supabase-js@2.121.0' in html, "Supabase client must use the pinned site version"),
        ('from("destinations")' in html and '.eq("status","published")' in html and '.limit(5)' in html, "preview must query only published destinations with a bounded result set"),
        ("sb_publishable_" in html and "service_role" not in html, "browser integration must use only a publishable key"),
        ("textContent=item.title" in html and 'imageUrl.protocol!=="https:"' in html, "CMS content must be rendered as text and images must use HTTPS"),
        ("grid.replaceChildren(...cards)" in html and 'document.querySelector(".dest-grid")?.addEventListener("click"' in html, "CMS destinations must preserve safe DOM rendering and delegated search interaction"),
        ('try{\n    const client=createClient(SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY' in html, "Supabase client initialization must be covered by the static fallback error handler"),


    ]
    ERRORS.extend(message for passed, message in checks if not passed)
    for image in audit.images:
        if not all(image.get(key) for key in ("alt", "width", "height")) or image.get("decoding") != "async":
            ERRORS.append(f"image needs alt, dimensions and async decoding: {image.get('src', '(missing src)')}")
    for ref in audit.links:
        if ref.startswith("#") and ref[1:] not in audit.ids: ERRORS.append(f"broken anchor: {ref}")
        if ref.startswith("../") and not (ROOT / ref[3:]).is_file(): ERRORS.append(f"broken local page link: {ref}")
    if not audit.scripts:
        ERRORS.append("inline JavaScript is missing")
    else:
        js = ROOT / "design-preview" / ".preview-check.js"
        js.write_text("\n".join(audit.scripts), encoding="utf-8")
        result = subprocess.run(["node", "--check", str(js)], capture_output=True, text=True)
        js.unlink(missing_ok=True)
        if result.returncode: ERRORS.append(f"JavaScript syntax error: {result.stderr.strip()}")

if ERRORS:
    print("VOEGO AIR 2.0 preview validation failed:")
    for error in ERRORS: print(f" - {error}")
    sys.exit(1)
print("VOEGO AIR 2.0 preview validation passed: accessibility, images, internal links and JavaScript syntax checked.")
