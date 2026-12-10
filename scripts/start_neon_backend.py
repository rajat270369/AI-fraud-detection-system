#!/usr/bin/env python3
"""Pass Neon Postgres credentials to the existing FRAUD-X Spring Boot application.

Reads DATABASE_URL from the process environment or project .env/.env.local,
converts it to Spring's JDBC_URL + DB_USER + DB_PASSWORD variables,
then starts or builds the backend. Secrets are never printed or written.
"""
from __future__ import annotations

import argparse
import os
from pathlib import Path
import shutil
import subprocess
import sys
from urllib.parse import unquote, urlsplit


def read_env(path: Path) -> dict[str, str]:
    values: dict[str, str] = {}
    if not path.is_file():
        return values
    for raw in path.read_text(encoding="utf-8-sig").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        if line.startswith("export "):
            line = line[7:]
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in ("'", '"'):
            value = value[1:-1]
        if key:
            values[key] = value
    return values


def locate_root() -> Path:
    return Path(__file__).resolve().parents[1]


def spring_environment(root: Path) -> tuple[dict[str, str], str, str]:
    # Neon deploy chooses .env if it already exists, otherwise .env.local.
    file = root / ".env" if (root / ".env").exists() else root / ".env.local"
    values = read_env(file)
    values.update({k: v for k, v in os.environ.items() if k in {"DATABASE_URL", "DATABASE_URL_UNPOOLED", "JDBC_URL", "DB_USER", "DB_PASSWORD", "SPRING_PROFILES_ACTIVE", "DEMO_ADMIN_PASSWORD", "DEMO_USER_PASSWORD", "FRONTEND_ORIGINS"}})
    source = values.get("DATABASE_URL") or values.get("DATABASE_URL_UNPOOLED", "")
    if not source:
        raise ValueError("DATABASE_URL is missing. Run 'neon deploy' from the project root, or export DATABASE_URL.")
    parsed = urlsplit(source)
    if parsed.scheme not in ("postgres", "postgresql") or not parsed.hostname:
        raise ValueError("DATABASE_URL must be a postgresql:// URL from Neon.")
    database = unquote(parsed.path.lstrip("/"))
    if not database or not parsed.username or parsed.password is None:
        raise ValueError("DATABASE_URL is missing a database name, username, or password.")
    port = parsed.port or 5432
    if any(c in database for c in "?#"):
        raise ValueError("Database name contains an unsupported character.")
    env = dict(os.environ)
    env["JDBC_URL"] = f"jdbc:postgresql://{parsed.hostname}:{port}/{database}?sslmode=require"
    env["DB_USER"] = unquote(parsed.username)
    env["DB_PASSWORD"] = unquote(parsed.password)
    for key in ("SPRING_PROFILES_ACTIVE", "DEMO_ADMIN_PASSWORD", "DEMO_USER_PASSWORD", "FRONTEND_ORIGINS"):
        if key not in env and key in values:
            env[key] = values[key]
    return env, parsed.hostname, database


def main() -> int:
    parser = argparse.ArgumentParser(description="Connect FRAUD-X Spring Boot to the Neon Postgres DATABASE_URL")
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--check-env", action="store_true", help="Validate the database URL (never prints passwords)")
    group.add_argument("--build", action="store_true", help="Build the Java backend with tests skipped")
    group.add_argument("--run", action="store_true", help="Start the Java backend using Neon")
    args = parser.parse_args()
    root = locate_root()
    try:
        env, host, dbname = spring_environment(root)
    except (ValueError, OSError) as exc:
        print(f"Neon configuration error: {exc}", file=sys.stderr)
        return 1
    print(f"Neon credentials parsed: host={host}, database={dbname} (password hidden)", flush=True)
    if args.check_env:
        return 0
    backend = root / "backend" if (root / "backend" / "pom.xml").is_file() else root
    if not (backend / "pom.xml").is_file():
        print("Could not find pom.xml in the project root or backend/. This adapter is for Spring Boot.", file=sys.stderr)
        return 2
    wrapper = backend / "mvnw"
    command = [str(wrapper)] if wrapper.exists() else ["mvn"]
    if not wrapper.exists() and not shutil.which("mvn"):
        print("Maven is missing. Install Maven in WSL or add the Maven wrapper (mvnw).", file=sys.stderr)
        return 3
    if args.build:
        command += ["-DskipTests", "package"]
    else:
        command += ["spring-boot:run"]
    return subprocess.run(command, cwd=backend, env=env, check=False).returncode


if __name__ == "__main__":
    raise SystemExit(main())
