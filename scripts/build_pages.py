#!/usr/bin/env python3
"""Build the public VOEGO AIR website artifact for GitHub Pages."""
from __future__ import annotations

import argparse
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
STATIC_FILES = (
    "manifest.webmanifest",
    "service-worker.js",
    "robots.txt",
    "sitemap.xml",
)
REQUIRED_DIRECTORIES = ("assets",)


def build_site(output_dir: Path) -> Path:
    output = output_dir.resolve()
    if output == ROOT or ROOT in output.parents and output == ROOT:
        raise ValueError("The Pages output directory cannot replace the repository root.")
    if output.exists():
        shutil.rmtree(output)
    output.mkdir(parents=True)

    html_files = sorted(ROOT.glob("*.html"))
    if not html_files:
        raise FileNotFoundError("No root HTML pages were found.")
    for source in html_files:
        shutil.copy2(source, output / source.name)

    for relative in STATIC_FILES:
        source = ROOT / relative
        if not source.is_file():
            raise FileNotFoundError(f"Required Pages asset is missing: {relative}")
        shutil.copy2(source, output / relative)

    for relative in REQUIRED_DIRECTORIES:
        source = ROOT / relative
        if not source.is_dir():
            raise FileNotFoundError(f"Required Pages directory is missing: {relative}")
        shutil.copytree(source, output / relative)

    custom_domain = ROOT / "CNAME"
    if custom_domain.is_file():
        shutil.copy2(custom_domain, output / "CNAME")

    (output / ".nojekyll").write_text("", encoding="utf-8")

    forbidden = ("agent-runtime-claude", "agent-runtime", "extension", ".github", "vercel.json", "netlify.toml", "wrangler.jsonc")
    leaked = [name for name in forbidden if (output / name).exists()]
    if leaked:
        raise RuntimeError(f"Non-site project content entered the Pages artifact: {', '.join(leaked)}")
    return output


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=ROOT / "dist")
    args = parser.parse_args()
    output = build_site(args.output)
    count = len(list(output.glob("*.html")))
    print(f"GitHub Pages artifact ready: {count} HTML files in {output}")


if __name__ == "__main__":
    main()
