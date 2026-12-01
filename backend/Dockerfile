FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1
WORKDIR /app

COPY requirements.txt .
RUN pip install -r requirements.txt

COPY . .
RUN useradd --system --uid 10001 appuser && chown -R appuser /app
USER appuser

ENV PORT=8000 ENVIRONMENT=production LOG_JSON=true
EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD python -c "import os,sys,urllib.request as u; sys.exit(0 if u.urlopen(f'http://127.0.0.1:{os.environ[\"PORT\"]}/api/health', timeout=4).status==200 else 1)"

# Apply migrations, then serve. exec so gunicorn receives SIGTERM for graceful shutdown.
CMD ["sh", "-c", "alembic upgrade head && exec gunicorn main:app -k uvicorn.workers.UvicornWorker -w ${WEB_CONCURRENCY:-2} -b 0.0.0.0:${PORT} --timeout 30 --graceful-timeout 20 --access-logfile -"]
