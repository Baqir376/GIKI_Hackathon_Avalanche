"""Load test: dashboards polling the API (what 50 open browser tabs do). Chain-reading endpoints are excluded on purpose:
they are cached and rate-limited by the public Fuji RPC, so they'd measure Avalanche's limiter, not our server.

  locust -f tests/load/locustfile.py --headless -u 50 -r 10 -t 30s --host http://127.0.0.1:8000
"""
from locust import HttpUser, between, task


class DashboardUser(HttpUser):
    wait_time = between(0.5, 1.5)

    @task(4)
    def progress(self):
        self.client.get("/api/demo/progress")

    @task(3)
    def stats(self):
        self.client.get("/api/stats")

    @task(2)
    def events(self):
        self.client.get("/api/events?limit=30", headers={"X-Demo-User": "bank_a"}, name="/api/events")

    @task(1)
    def private_denied(self):
        # cross-bank access must stay denied (403) under load too
        with self.client.get("/api/banks/bank_a/private", headers={"X-Demo-User": "bank_b"}, catch_response=True, name="/api/banks/[other]/private (expect 403)") as r:
            r.success() if r.status_code == 403 else r.failure(f"expected 403, got {r.status_code}")
