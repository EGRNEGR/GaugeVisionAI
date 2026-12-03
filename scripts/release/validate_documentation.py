"""Verify release-specific local links, checksums, and static diagrams."""
from __future__ import annotations

import hashlib
from html.parser import HTMLParser
import json
from pathlib import Path
import re
from urllib.parse import unquote, urlsplit
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[2]
MARKDOWN_LINK = re.compile(r'\]\((?:<([^>]+)>|([^\s()]+))\)')
HEADING = re.compile(r'(?m)^#{1,6}\s+(.+)$')


class Links(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.links: list[str] = []
        self.ids: set[str] = set()

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        for name, value in attrs:
            if value and name in {'href', 'src'}:
                self.links.append(value)
            if value and name == 'id':
                self.ids.add(value)


def document(path: Path) -> tuple[list[str], set[str]]:
    text = path.read_text(encoding='utf-8-sig')
    if path.suffix == '.html':
        parsed = Links()
        parsed.feed(text)
        return parsed.links, parsed.ids
    links = [a or b for a, b in MARKDOWN_LINK.findall(text)]
    anchors = {re.sub(r'[^\w\s-]', '', h.lower()).replace(' ', '-') for h in HEADING.findall(text)}
    return links, anchors


def check_link(path: Path, url: str, anchors: set[str]) -> str | None:
    target = urlsplit(url)
    if target.scheme or target.netloc or not (target.path or target.fragment):
        return None
    local = (path.parent / unquote(target.path)).resolve() if target.path else path
    if not local.is_relative_to(ROOT) or not local.exists():
        return 'missing file'
    if target.fragment and local.suffix in {'.md', '.html'}:
        known = anchors if local == path else document(local)[1]
        if unquote(target.fragment) not in known:
            return 'missing anchor'
    return None


def main() -> None:
    names = ('ARCHITECTURE', 'SECURITY', 'DEPLOYMENT', 'KNOWN_LIMITATIONS',
             'VERIFIED_PRODUCT_CLAIMS', 'TESTING', 'BENCHMARKS', 'VERSION_COMPARISON')
    files = [ROOT / f'docs/{name}.md' for name in names]
    files += [ROOT / name for name in (
        'README.md', 'CHANGELOG.md', 'RELEASE_NOTES_4.0.md',
        'docs/evidence/README.md', 'docs/images/v4/README.md',
        'docs/pilot/PILOT_DEPLOYMENT_GUIDE.md', 'docs/pilot/FIELD_ACCEPTANCE_PROTOCOL.md',
        'site/results/index.html', 'site/v6/index.html', 'site/v6/engineering.html', 'site/v6/showcase/index.html',
        'scripts/release-demo/README.md',
    )]
    errors = []
    count = 0
    for path in files:
        links, anchors = document(path)
        for link in links:
            count += 1
            if issue := check_link(path, link, anchors):
                errors.append(f'{path.relative_to(ROOT)}: {link}: {issue}')
    diagrams = ROOT / 'docs/release/figures'
    for image in diagrams.glob('*.svg'):
        ET.parse(image)
    for diagram in diagrams.glob('*.mmd'):
        text = diagram.read_text(encoding='utf-8')
        if not text.startswith(('flowchart ', 'sequenceDiagram', 'graph ')):
            errors.append(f'{diagram.name}: missing Mermaid diagram declaration')
    records = json.loads((ROOT / 'docs/evidence/evidence_manifest.json').read_text(encoding='utf-8'))['files']
    for record in records:
        source = ROOT / 'docs/evidence' / record['path']
        digest = hashlib.sha256(source.read_bytes()).hexdigest()
        if digest != record['sha256']:
            errors.append(f'{source.name}: checksum mismatch')
    if errors:
        raise SystemExit('\n'.join(errors))
    print(f'{len(files)} documents; {count} references; {len(records)} evidence hashes; '
          f'{len(list(diagrams.glob("*.svg")))} SVGs; {len(list(diagrams.glob("*.mmd")))} Mermaid sources')


if __name__ == '__main__':
    main()
