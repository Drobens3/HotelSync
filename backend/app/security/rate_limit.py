"""Fixed-window rate limiter backed by Redis, with an in-process fallback when
Redis is not configured or unreachable (single-instance development only)."""

import logging
import threading
import time

from fastapi import HTTPException, Request, status

from app.core.config import get_settings

log = logging.getLogger(__name__)


class RateLimiter:
    def __init__(self) -> None:
        self._redis = None
        self._local: dict[str, tuple[int, float]] = {}
        self._lock = threading.Lock()
        url = get_settings().redis_url
        if url:
            try:
                import redis

                client = redis.Redis.from_url(url, socket_timeout=0.5, socket_connect_timeout=0.5)
                client.ping()
                self._redis = client
            except Exception:  # noqa: BLE001
                log.warning("Redis unavailable; using in-memory rate limiting")

    def hit(self, key: str, limit: int, window_seconds: int = 60) -> bool:
        """Count one request; return False if the limit is exceeded."""
        bucket = f"rl:{key}:{int(time.time() // window_seconds)}"
        if self._redis is not None:
            try:
                pipe = self._redis.pipeline()
                pipe.incr(bucket)
                pipe.expire(bucket, window_seconds)
                count = pipe.execute()[0]
                return count <= limit
            except Exception:  # noqa: BLE001
                log.warning("Redis error during rate limiting; falling back to memory")
        with self._lock:
            count, expires = self._local.get(bucket, (0, time.time() + window_seconds))
            count += 1
            self._local[bucket] = (count, expires)
            if len(self._local) > 10_000:
                now = time.time()
                self._local = {k: v for k, v in self._local.items() if v[1] > now}
            return count <= limit

    def reset(self) -> None:
        with self._lock:
            self._local.clear()
        if self._redis is not None:
            for k in self._redis.scan_iter("rl:*"):
                self._redis.delete(k)


limiter = RateLimiter()


def client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def auth_rate_limit(request: Request) -> None:
    key = f"auth:{request.url.path}:{client_ip(request)}"
    if not limiter.hit(key, get_settings().rate_limit_auth_per_minute):
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Too many attempts. Try again in a minute.")


def safe_ip(request: Request | None) -> str | None:
    """Client IP if it parses as an address (stored in INET columns), else None."""
    import ipaddress

    if request is None or request.client is None:
        return None
    try:
        return str(ipaddress.ip_address(request.client.host))
    except ValueError:
        return None
