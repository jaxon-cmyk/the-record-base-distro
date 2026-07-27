FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PYTHONPATH=/app

WORKDIR /app

COPY crm/api/requirements.txt /tmp/crm-requirements.txt
RUN pip install --no-cache-dir -r /tmp/crm-requirements.txt

COPY crm /app/crm

RUN useradd --create-home --uid 10001 crm \
    && chown -R crm:crm /app

USER crm

EXPOSE 8010

CMD ["uvicorn", "crm.api.app:app", "--host", "0.0.0.0", "--port", "8010", "--proxy-headers", "--forwarded-allow-ips=*"]
