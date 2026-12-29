"""Updates sherlock_worker/sites.json from Sherlock's latest list.

    uv run scripts/update_sites.py                  # the sites that are in it now
    uv run scripts/update_sites.py --add Letterboxd # and another one

Review the changes before you commit them: they decide which addresses the worker asks.
"""

import argparse
import json
import sys
from pathlib import Path

import requests

SOURCE = (
    "https://raw.githubusercontent.com/sherlock-project/sherlock/master/"
    "sherlock_project/resources/data.json"
)
SITES_FILE = Path(__file__).parents[1] / "sherlock_worker" / "sites.json"


def main() -> None:
    parser = argparse.ArgumentParser(description="Updates the list of sites.")
    parser.add_argument("--add", nargs="+", default=[], metavar="SITE")
    options = parser.parse_args()

    current = json.loads(SITES_FILE.read_text(encoding="utf-8"))
    response = requests.get(SOURCE, timeout=30)
    response.raise_for_status()
    latest = response.json()

    if unknown := [name for name in options.add if name not in latest]:
        sys.exit(f"Not in Sherlock's list: {', '.join(unknown)}")
    if gone := [name for name in current if name not in latest]:
        print(f"Removed, as Sherlock no longer has them: {', '.join(gone)}")
    names = sorted({*current, *options.add} & latest.keys(), key=str.lower)
    sites = {name: latest[name] for name in names}
    SITES_FILE.write_text(
        json.dumps(sites, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    print(f"{len(sites)} sites")


if __name__ == "__main__":
    main()
