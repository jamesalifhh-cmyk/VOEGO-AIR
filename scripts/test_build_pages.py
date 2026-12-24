#!/usr/bin/env python3
"""Tests the public-site allowlist used by the GitHub Pages artifact builder."""
from pathlib import Path
from tempfile import TemporaryDirectory

from build_pages import build_site

ROOT = Path(__file__).resolve().parents[1]
WORKFLOW = ROOT / ".github" / "workflows" / "pages.yml"


def main() -> None:
    workflow = WORKFLOW.read_text(encoding="utf-8")
    assert "workflow_dispatch" in workflow, "Manual deployment trigger must remain available."
    assert "if: github.ref == 'refs/heads/main'" in workflow, "Pages deployment must be restricted to main even for manual dispatch."
    with TemporaryDirectory(prefix="voego-pages-test-") as temporary:
        output = build_site(Path(temporary) / "site")
        source_html = {path.name for path in ROOT.glob("*.html")}
        built_html = {path.name for path in output.glob("*.html")}
        assert built_html == source_html, "Every root HTML page must be included exactly once."
        for required in ("manifest.webmanifest", "service-worker.js", "robots.txt", "sitemap.xml", ".nojekyll"):
            assert (output / required).is_file(), f"Missing public site file: {required}"
        assert (output / "assets" / "voego-app-icon.svg").is_file()
        assert (output / "assets" / "voego-visual.css").is_file()
        for forbidden in ("agent-runtime-claude", "agent-runtime", "extension", ".github", "vercel.json", "netlify.toml", "wrangler.jsonc", "voego_air_site_inicial(1).zip"):
            assert not (output / forbidden).exists(), f"Private or non-site content must not be published: {forbidden}"
    print("GitHub Pages artifact tests passed.")


if __name__ == "__main__":
    main()
