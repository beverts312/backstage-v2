# The Sherlock worker. Everything is built in here, so the host only needs Docker. Build
# from this folder:
#
#   docker build .
#
# Temporal's native module needs glibc, so don't switch this to Alpine.

FROM python:3.13-slim-trixie AS build
RUN pip install --no-cache-dir uv==0.11.32
WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN --mount=type=cache,target=/root/.cache/uv \
    UV_LINK_MODE=copy uv sync --locked --no-dev --compile-bytecode

FROM python:3.13-slim-trixie
RUN useradd --uid 1000 --no-create-home worker
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
COPY --from=build /app/.venv ./.venv
COPY sherlock_worker ./sherlock_worker
USER worker
CMD [".venv/bin/python", "-m", "sherlock_worker"]
