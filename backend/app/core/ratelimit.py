"""Limite de acessos por chave (IP) às páginas públicas, na memória do processo.

Um servidor e um processo da API: suficiente para barrar quem tenta adivinhar links."""

import time
from collections import deque
from collections.abc import Callable
from threading import Lock


class RateLimiter:
    def __init__(
        self, limit: int, window_seconds: float, clock: Callable[[], float] = time.monotonic
    ) -> None:
        self.limit = limit
        self.window = window_seconds
        self.clock = clock
        self._hits: dict[str, deque[float]] = {}
        self._lock = Lock()

    def _recent(self, key: str, now: float) -> deque[float]:
        hits = self._hits.setdefault(key, deque())
        while hits and now - hits[0] >= self.window:
            hits.popleft()
        return hits

    def blocked(self, key: str) -> bool:
        """Já passou do limite? (só consulta, não conta)"""
        with self._lock:
            return len(self._recent(key, self.clock())) >= self.limit

    def hit(self, key: str) -> None:
        now = self.clock()
        with self._lock:
            self._recent(key, now).append(now)
            if len(self._hits) > 10_000:  # a memória não cresce sem fim
                self._hits = {
                    k: v for k, v in self._hits.items() if v and now - v[-1] < self.window
                }

    def allow(self, key: str) -> bool:
        """Conta o acesso e diz se ainda está dentro do limite."""
        if self.blocked(key):
            return False
        self.hit(key)
        return True
