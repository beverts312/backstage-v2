"""Checks one username on one site, with Sherlock."""

from collections.abc import Callable

from sherlock_project.notify import QueryNotify
from sherlock_project.result import QueryStatus
from sherlock_project.sherlock import sherlock

from .models import SiteResult

# How a site is checked: its name, its entry in sites.json, and the username.
Check = Callable[[str, dict, str], SiteResult]

SITE_TIMEOUT_SECONDS = 15
"""How long a site may be silent."""

# 999 is LinkedIn's answer to bots.
BLOCKED_CODES = {401, 403, 407, 429, 451, 503, 999}


def check_site(site: str, info: dict, username: str) -> SiteResult:
    # A copy, as Sherlock writes to what it gets.
    answer = sherlock(
        username, {site: dict(info)}, QueryNotify(), timeout=SITE_TIMEOUT_SECONDS
    )[site]
    status = answer["status"].status

    def unknown(reason):
        return SiteResult(username, site, "unknown", reason=reason)

    if status == QueryStatus.ILLEGAL:
        # The site doesn't allow such a username, so nobody has it.
        return SiteResult(username, site, "not-found")
    if status == QueryStatus.WAF:
        return unknown("blocked")
    if status == QueryStatus.UNKNOWN:
        timed_out = answer["status"].context == "Timeout Error"
        return unknown("timeout" if timed_out else "failed")

    # On most sites Sherlock takes every error for "not found", and on some for "found".
    code = answer["http_status"]
    if code not in _not_found_codes(info):
        if code in BLOCKED_CODES:
            return unknown("blocked")
        if code >= 500:
            return unknown("failed")
    if status == QueryStatus.CLAIMED:
        return SiteResult(username, site, "found", url=answer["url_user"])
    return SiteResult(username, site, "not-found")


def _not_found_codes(info: dict) -> list[int]:
    codes = info.get("errorCode", [])
    return codes if isinstance(codes, list) else [codes]


def fake_check_site(site: str, info: dict, username: str) -> SiteResult:
    """Made-up results for tests and development, always the same and without network.

    Nobody has a username that starts with "nobody". Of the others, every third site has
    a profile, and every third can't be checked.
    """
    kind = sum(site.encode()) % 3
    if kind == 0:
        return SiteResult(username, site, "unknown", reason="blocked")
    if kind == 1 or username.startswith("nobody"):
        return SiteResult(username, site, "not-found")
    return SiteResult(username, site, "found", url=info["url"].replace("{}", username))
