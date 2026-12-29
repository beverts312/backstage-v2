import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import pytest

from sherlock_worker import search
from sherlock_worker.models import SiteResult
from sherlock_worker.search import check_site, fake_check_site
from sherlock_worker.sites import load_sites


class FakeSites(BaseHTTPRequestHandler):
    """/<code>/<username> answers with that code, and /page/ with a page for anyone."""

    def do_GET(self):
        _, kind, username = self.path.split("/")
        if kind == "slow":
            time.sleep(1)
        code = int(kind) if kind.isdecimal() else 200
        if kind == "profiles" and username != "jane":
            code = 404
        missing = kind == "page" and username != "jane"
        body = b"Nobody here" if missing else b"Hello"
        self.send_response(code)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if self.command == "GET":
            self.wfile.write(body)

    do_HEAD = do_GET

    def log_message(self, *args):
        pass


@pytest.fixture(scope="module")
def base():
    server = ThreadingHTTPServer(("127.0.0.1", 0), FakeSites)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{server.server_port}"
    server.shutdown()


def site(base, kind, error_type="status_code", **more):
    return {
        "url": f"{base}/{kind}/{{}}",
        "urlMain": base,
        "errorType": error_type,
        **more,
    }


def test_finds_a_profile_by_status_code(base):
    info = site(base, "profiles")
    assert check_site("A", info, "jane") == SiteResult(
        "jane", "A", "found", url=f"{base}/profiles/jane"
    )
    assert check_site("A", info, "john") == SiteResult("john", "A", "not-found")
    assert "request_future" not in info


def test_finds_a_profile_by_message(base):
    info = site(base, "page", "message", errorMsg="Nobody here")
    assert check_site("A", info, "jane").status == "found"
    assert check_site("A", info, "john").status == "not-found"


@pytest.mark.parametrize(
    ("code", "reason"),
    [(403, "blocked"), (429, "blocked"), (999, "blocked"), (500, "failed")],
)
@pytest.mark.parametrize("error_type", ["status_code", "message"])
def test_does_not_take_an_error_for_an_answer(base, code, reason, error_type):
    # Sherlock itself says "not found" for the first type, and "found" for the second.
    info = site(base, code, error_type, errorMsg="Nobody here")
    assert check_site("A", info, "jane") == SiteResult(
        "jane", "A", "unknown", reason=reason
    )


@pytest.mark.parametrize("error_code", [403, [403, 404]])
def test_an_error_can_be_how_a_site_says_not_found(base, error_code):
    info = site(base, 403, errorCode=error_code)
    assert check_site("A", info, "jane").status == "not-found"


def test_a_username_the_site_does_not_allow_is_not_there(base):
    info = site(base, 500, regexCheck="^[a-z]+$")
    assert check_site("A", info, "jane.doe") == SiteResult("jane.doe", "A", "not-found")


def test_says_when_a_site_is_slow_or_away(base, monkeypatch):
    monkeypatch.setattr(search, "SITE_TIMEOUT_SECONDS", 0.2)
    assert check_site("A", site(base, "slow"), "jane").reason == "timeout"
    away = site("http://127.0.0.1:1", "x")
    assert check_site("A", away, "jane").reason == "failed"


def test_the_sites_are_ones_that_sherlock_can_check():
    sites = load_sites()
    assert len(sites) > 30
    for info in sites.values():
        assert info["url"].startswith("https://") and "{}" in info["url"]
        assert info.get("urlProbe", "https://").startswith("https://")
        assert not info.get("isNSFW")


def test_made_up_results_have_every_status():
    sites = load_sites()
    for username, statuses in {
        "jane": {"found", "not-found", "unknown"},
        "nobody1": {"not-found", "unknown"},
    }.items():
        results = [fake_check_site(name, info, username) for name, info in sites.items()]
        assert {result.status for result in results} == statuses
        for result in results:
            assert (result.url is not None) == (result.status == "found")
            assert (result.reason is not None) == (result.status == "unknown")
