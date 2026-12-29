"""What goes in and out of the workflow. Callers see these names as JSON."""

import re
from dataclasses import dataclass
from typing import Literal

MAX_USERNAMES = 5
MAX_USERNAME_LENGTH = 64

Status = Literal["found", "not-found", "unknown"]
Reason = Literal["blocked", "failed", "timeout", "unsupported-site"]


@dataclass
class FindProfilesInput:
    usernames: list[str]
    sites: list[str] | None = None
    """Names from sites.json. All of them if left out."""


@dataclass
class CheckInput:
    username: str
    site: str


@dataclass
class SiteResult:
    username: str
    site: str
    status: Status
    url: str | None = None
    """The profile. Only if it was found."""
    reason: Reason | None = None
    """Why the site couldn't be checked. Only if the status is unknown."""


@dataclass
class FindProfilesResult:
    results: list[SiteResult]


@dataclass
class Progress:
    done: int
    total: int


def username_problem(username: object) -> str | None:
    """What is wrong with a username, without repeating it.

    It ends up in URLs. It may not start with a dash either, so that it is never read as
    an option should it get to a command line.
    """
    if not isinstance(username, str) or not username:
        return "must be text"
    if len(username) > MAX_USERNAME_LENGTH:
        return f"must have at most {MAX_USERNAME_LENGTH} characters"
    if not re.fullmatch(r"[\w.][\w.-]*", username) or not re.search(r"\w", username):
        return "may only have letters, digits, _, . and -, and not start with -"
    return None
