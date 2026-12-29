import asyncio
from datetime import timedelta

from temporalio import workflow
from temporalio.common import RetryPolicy
from temporalio.exceptions import ActivityError, ApplicationError, is_cancelled_exception

from .models import (
    MAX_USERNAMES,
    CheckInput,
    FindProfilesInput,
    FindProfilesResult,
    Progress,
    SiteResult,
    username_problem,
)

SEARCH_LIMIT = timedelta(minutes=5)
"""After this, sites without an answer count as not checked."""

CHECK_LIMIT = timedelta(seconds=45)
"""For one site. Longer than the timeout in search.py, which is per wait for data."""

RETRY = RetryPolicy(initial_interval=timedelta(seconds=2), maximum_attempts=2)


@workflow.defn(name="findProfilesWorkflow")
class FindProfilesWorkflow:
    """Looks for usernames on social sites. Changes nothing."""

    def __init__(self) -> None:
        self._done = 0
        self._total = 0

    @workflow.query(name="progress")
    def progress(self) -> Progress:
        return Progress(done=self._done, total=self._total)

    @workflow.run
    async def run(self, input: FindProfilesInput) -> FindProfilesResult:
        usernames = _unique(input.usernames)
        _check_usernames(usernames)
        sites = input.sites
        if sites is None:
            sites = await workflow.execute_activity(
                "listSites",
                result_type=list[str],
                schedule_to_close_timeout=SEARCH_LIMIT,
                start_to_close_timeout=timedelta(seconds=10),
            )
        # By username, so that a site doesn't get all of them at once.
        checks = [
            CheckInput(username=username, site=site)
            for username in usernames
            for site in _unique(sites)
        ]
        self._total = len(checks)
        deadline = workflow.now() + SEARCH_LIMIT
        return FindProfilesResult(
            results=list(
                await asyncio.gather(*(self._check(check, deadline) for check in checks))
            )
        )

    async def _check(self, check: CheckInput, deadline) -> SiteResult:
        try:
            return await workflow.execute_activity(
                "checkSite",
                check,
                result_type=SiteResult,
                # Also counts the wait for a free worker.
                schedule_to_close_timeout=deadline - workflow.now(),
                start_to_close_timeout=CHECK_LIMIT,
                retry_policy=RETRY,
            )
        except ActivityError as error:
            if is_cancelled_exception(error):
                raise
            return SiteResult(check.username, check.site, "unknown", reason="timeout")
        finally:
            self._done += 1


def _unique(values: list[str]) -> list[str]:
    return list(dict.fromkeys(values))


def _check_usernames(usernames: list[str]) -> None:
    problem = None
    if not usernames:
        problem = "There are no usernames"
    elif len(usernames) > MAX_USERNAMES:
        problem = f"At most {MAX_USERNAMES} usernames can be searched at once"
    else:
        for i, username in enumerate(usernames, 1):
            if reason := username_problem(username):
                problem = f"Username {i} {reason}"
                break
    if problem:
        raise ApplicationError(problem, type="InvalidInput", non_retryable=True)
