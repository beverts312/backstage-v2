"""The sites it can search, from Sherlock's list. See scripts/update_sites.py."""

import json
from pathlib import Path

SITES_FILE = Path(__file__).parent / "sites.json"


def load_sites() -> dict[str, dict]:
    return json.loads(SITES_FILE.read_text(encoding="utf-8"))
