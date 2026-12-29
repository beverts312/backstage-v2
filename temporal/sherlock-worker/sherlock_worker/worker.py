from concurrent.futures import Executor
from datetime import timedelta

from temporalio.client import Client
from temporalio.worker import Worker

from .activities import Activities
from .search import Check
from .workflows import FindProfilesWorkflow


def create_worker(
    client: Client,
    *,
    task_queue: str,
    sites: dict[str, dict],
    check: Check,
    jobs: int,
    executor: Executor,
    **options,
) -> Worker:
    activities = Activities(sites, check, executor)
    return Worker(
        client,
        task_queue=task_queue,
        workflows=[FindProfilesWorkflow],
        activities=[activities.list_sites, activities.check_site],
        max_concurrent_activities=jobs,
        graceful_shutdown_timeout=timedelta(seconds=5),
        **options,
    )
