# 0003: Local development database

Date: 2026-10-13 · Status: accepted

## Decision

Local development uses PostgreSQL 17 started from the `embedded-postgres` npm package (`tools/dev-db`), on port 54329, with data in `.data/postgres` (git-ignored). It runs two databases: `railivo` (development) and `railivo_test` (wiped by the API tests).

## Why

Installing PostgreSQL with winget failed (the EnterpriseDB download returned 403), and an embedded server needs no administrator rights or Windows service. CI uses the official `postgres:17` Docker image; staging and production will use a managed PostgreSQL 17.

## Trade-off

The embedded package is labelled beta. It is only ever used on a developer's machine.
