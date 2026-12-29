import asyncio
import logging
import os
import signal
from concurrent.futures import ThreadPoolExecutor

from temporalio.client import Client

from .config import read_config
from .search import check_site, fake_check_site
from .sites import load_sites
from .worker import create_worker


async def main() -> None:
    config = read_config(os.environ)
    client = await Client.connect(
        config.temporal_address, namespace=config.temporal_namespace
    )
    stop = asyncio.Event()
    for sig in (signal.SIGTERM, signal.SIGINT):
        asyncio.get_running_loop().add_signal_handler(sig, stop.set)
    # More threads than jobs: a check that Temporal gave up on keeps its thread until the
    # site lets go.
    executor = ThreadPoolExecutor(config.jobs * 4)
    async with create_worker(
        client,
        task_queue=config.task_queue,
        sites=load_sites(),
        check=fake_check_site if config.fake else check_site,
        jobs=config.jobs,
        executor=executor,
    ):
        logging.info("Worker started%s", ", with made-up results" if config.fake else "")
        await stop.wait()
    executor.shutdown(wait=False, cancel_futures=True)


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    asyncio.run(main())
