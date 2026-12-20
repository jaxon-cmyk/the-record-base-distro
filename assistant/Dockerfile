FROM node:22-bookworm-slim AS web
WORKDIR /build
RUN corepack enable && corepack prepare pnpm@11.25.0 --activate
COPY web/package.json web/pnpm-lock.yaml web/pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY web/ ./
RUN pnpm build

FROM python:3.12-slim AS app
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
WORKDIR /app/api
COPY api/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt && useradd --create-home assistant
COPY api/app ./app
COPY --from=web /build/dist /app/web/dist
USER assistant
EXPOSE 8098
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8098", "--no-proxy-headers"]

