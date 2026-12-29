import asyncio
import logging
from concurrent.futures import Executor

from temporalio import activity

from .models import CheckInput, SiteResult
from .search import Check

logger = logging.getLogger(__name__)


class Activities:
    def __init__(self, sites: dict[str, dict], check: Check, executor: Executor):
        self._sites = sites
        self._check = check
        self._executor = executor

    @activity.defn(name="listSites")
    async def list_sites(self) -> list[str]:
        return list(self._sites)

    @activity.defn(name="checkSite")
    async def check_site(self, input: CheckInput) -> SiteResult:
        """Never fails because of the site: then the result is unknown."""
        info = self._sites.get(input.site)
        if info is None:
            return SiteResult(
                input.username, input.site, "unknown", reason="unsupported-site"
            )
        try:
            return await asyncio.get_running_loop().run_in_executor(
                self._executor, self._check, input.site, info, input.username
            )
        except Exception as error:
            # Its message may have the username.
            logger.warning("Could not check %s: %s", input.site, type(error).__name__)
            return SiteResult(input.username, input.site, "unknown", reason="failed")
