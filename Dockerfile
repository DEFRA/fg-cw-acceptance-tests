FROM node:22.13.1-bookworm-slim

ENV TZ="Europe/London"

USER root

RUN apt-get update && apt-get install -y --no-install-recommends \
    openjdk-17-jre-headless \
    curl \
    awscli \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package*.json ./
RUN npm ci
RUN npx playwright install --with-deps chromium

COPY . .

ENTRYPOINT [ "./entrypoint.sh" ]
