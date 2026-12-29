from collections.abc import Mapping
from dataclasses import dataclass


@dataclass
class Config:
    temporal_address: str
    temporal_namespace: str
    task_queue: str
    jobs: int
    """How many sites to check at the same time."""
    fake: bool
    """Returns made-up results, without asking any site."""


def read_config(env: Mapping[str, str]) -> Config:
    jobs = env.get("SHERLOCK_JOBS") or "10"
    if not jobs.isdecimal() or not 1 <= int(jobs) <= 50:
        raise ValueError("SHERLOCK_JOBS must be a whole number from 1 to 50")
    fake = env.get("SHERLOCK_FAKE") or "false"
    if fake not in ("true", "false"):
        raise ValueError("SHERLOCK_FAKE must be true or false")
    return Config(
        temporal_address=env.get("TEMPORAL_ADDRESS") or "localhost:7233",
        temporal_namespace=env.get("TEMPORAL_NAMESPACE") or "default",
        task_queue=env.get("SHERLOCK_TASK_QUEUE") or "sherlock",
        jobs=int(jobs),
        fake=fake == "true",
    )
