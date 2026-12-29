import asyncio
import logging
import os
import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from contextlib import asynccontextmanager
from datetime import timedelta

import pytest
import pytest_asyncio
from temporalio.client import WorkflowFailureError
from temporalio.exceptions import ApplicationError, CancelledError
from temporalio.testing import WorkflowEnvironment
from temporalio.worker import UnsandboxedWorkflowRunner

from sherlock_worker import workflows
from sherlock_worker.models import SiteResult
from sherlock_worker.worker import create_worker

SITES = {name: {"url": f"https://{name}.example/{{}}"} for name in ("a", "b", "c")}


def found(site, info, username):
    return SiteResult(username, site, "found", url=info["url"].replace("{}", username))


@pytest.fixture(scope="module")
def executor():
    executor = ThreadPoolExecutor(20)
    yield executor
    executor.shutdown(wait=False, cancel_futures=True)


@pytest_asyncio.fixture(scope="module")
async def client():
    async with await WorkflowEnvironment.start_local(
        dev_server_existing_path=os.environ.get("TEMPORAL_CLI_PATH")
    ) as env:
        yield env.client


@pytest.fixture
def running(client, executor):
    @asynccontextmanager
    async def running(check, jobs=10, **options):
        """Runs a worker, and gives a function that starts the workflow."""
        queue = str(uuid.uuid4())
        async with create_worker(
            client,
            task_queue=queue,
            sites=SITES,
            check=check,
            jobs=jobs,
            executor=executor,
            **options,
        ):
            # As JSON, like callers in other languages.
            yield lambda input: client.start_workflow(
                "findProfilesWorkflow",
                input,
                id=str(uuid.uuid4()),
                task_queue=queue,
                execution_timeout=timedelta(seconds=30),
            )

    return running


async def test_searches_all_sites_for_each_username(running):
    async with running(found) as start:
        handle = await start({"usernames": ["jane", "jdoe", "jane"]})
        result = await handle.result()
        assert [(r["username"], r["site"]) for r in result["results"]] == [
            (username, site) for username in ("jane", "jdoe") for site in "abc"
        ]
        assert result["results"][0] == {
            "username": "jane",
            "site": "a",
            "status": "found",
            "url": "https://a.example/jane",
            "reason": None,
        }
        assert await handle.query("progress") == {"done": 6, "total": 6}


async def test_searches_only_the_given_sites(running):
    async with running(found) as start:
        handle = await start({"usernames": ["jane"], "sites": ["b", "gone"]})
        b, gone = (await handle.result())["results"]
        assert (b["site"], b["status"]) == ("b", "found")
        assert (gone["status"], gone["reason"]) == ("unknown", "unsupported-site")


async def test_a_site_that_fails_does_not_fail_the_search(running, caplog):
    def check(site, info, username):
        if site == "b":
            raise RuntimeError(f"No connection to /{username}")
        return found(site, info, username)

    with caplog.at_level(logging.DEBUG, logger="sherlock_worker"):
        async with running(check) as start:
            result = await (await start({"usernames": ["jane"]})).result()
    assert [r["status"] for r in result["results"]] == ["found", "unknown", "found"]
    assert result["results"][1]["reason"] == "failed"
    assert "Could not check b: RuntimeError" in caplog.text
    assert "jane" not in caplog.text


@pytest.mark.parametrize(
    ("usernames", "message"),
    [
        ([], "There are no usernames"),
        (["a", "b", "c", "d", "e", "f"], "At most 5 usernames"),
        (["jane", "--help"], "Username 2 may only have"),
    ],
)
async def test_rejects_wrong_usernames(running, usernames, message):
    async with running(found) as start:
        with pytest.raises(WorkflowFailureError) as failure:
            await (await start({"usernames": usernames})).result()
    assert isinstance(failure.value.cause, ApplicationError)
    assert message in failure.value.cause.message
    assert "--help" not in failure.value.cause.message


async def test_has_a_time_limit(running, monkeypatch):
    monkeypatch.setattr(workflows, "SEARCH_LIMIT", timedelta(seconds=2))
    release = threading.Event()

    def check(site, info, username):
        if site == "b":
            release.wait(20)
        return found(site, info, username)

    try:
        # The sandbox loads its own copy of the module, without the shorter limit.
        async with running(check, workflow_runner=UnsandboxedWorkflowRunner()) as start:
            result = await (await start({"usernames": ["jane"]})).result()
    finally:
        release.set()
    assert [r["status"] for r in result["results"]] == ["found", "unknown", "found"]
    assert result["results"][1]["reason"] == "timeout"


async def test_shows_progress_and_can_be_cancelled(running):
    release = threading.Event()
    checked = []

    def check(site, info, username):
        checked.append(site)
        if len(checked) == 2:
            release.wait(20)
        return found(site, info, username)

    try:
        # One at a time, so that the last site waits for the second.
        async with running(check, jobs=1) as start:
            handle = await start({"usernames": ["jane"]})
            limit = time.monotonic() + 10
            while await handle.query("progress") != {"done": 1, "total": 3}:
                assert time.monotonic() < limit
                await asyncio.sleep(0.05)
            await handle.cancel()
            with pytest.raises(WorkflowFailureError) as failure:
                await handle.result()
            assert isinstance(failure.value.cause, CancelledError)
            release.set()
            await asyncio.sleep(0.5)
    finally:
        release.set()
    assert len(checked) == 2
