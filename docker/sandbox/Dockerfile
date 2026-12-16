FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PYTHONNOUSERSITE=1 \
    PIP_NO_CACHE_DIR=1

RUN pip install --no-cache-dir pytest==8.3.4 numpy==2.1.3

RUN groupadd --system --gid 10001 sandbox \
    && useradd --system --uid 10001 --gid sandbox --no-create-home sandbox

WORKDIR /workspace
USER sandbox

CMD ["python3", "--version"]
