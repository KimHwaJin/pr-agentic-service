"""Issuing and revoking keys: tenant approval is ours alone (2026-11-01)."""

from types import SimpleNamespace

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

from src.dtest.api_service import deps
from src.dtest.api_service.routers import api_clients as router
from src.dtest.api_service.services import api_clients
from src.dtest.core.config import Settings
from src.dtest.core.models import ApiClient


class _Db:
    def __init__(self):
        self.rows: list[ApiClient] = []

    def sessions(self):
        db = self

        class Session:
            async def __aenter__(self):
                return self

            async def __aexit__(self, *exc):
                return False

            async def scalar(self, statement):
                params = statement.compile().params
                if "status_1" in params:  # an active key of the tenant
                    return next(
                        (
                            r.id
                            for r in db.rows
                            if r.tenant == params["tenant_1"]
                            and r.status == params["status_1"]
                        ),
                        None,
                    )
                name = params.get("name_1")
                return next((r.id for r in db.rows if r.name == name), None)

            async def execute(self, statement):  # mark the tenant pending
                params = statement.compile().params
                for r in db.rows:
                    if r.tenant == params["tenant_1"]:
                        r.batches_disable_pending = params[
                            "batches_disable_pending"
                        ]

            async def flush(self):
                pass

            async def scalars(self, statement):
                tenant = statement.compile().params.get("tenant_1")
                return SimpleNamespace(
                    all=lambda: [
                        r
                        for r in db.rows
                        if r.tenant == tenant and r.status != "revoked"
                    ]
                )

            async def get(self, model, key):
                return next((r for r in db.rows if r.id == key), None)

            def add(self, row):
                row.id = row.id or f"c-{len(db.rows) + 1}"
                row.created_at = row.updated_at = api_clients.utcnow()
                db.rows.append(row)

            async def commit(self):
                pass

            async def refresh(self, row):
                pass

        return Session()


@pytest.fixture
def setup(monkeypatch):
    async def owner(services, tenant, user_id):  # deps.key_owner's answer
        if user_id == "nobody":
            raise HTTPException(422, "user_id is not one of ours.")
        return user_id.lower()

    monkeypatch.setattr(router, "key_owner", owner)
    db = _Db()
    app = FastAPI()
    app.include_router(router.router)
    app.state.services = SimpleNamespace(
        settings=Settings(executor_tenant_id="ours"), db=db
    )
    app.dependency_overrides[deps.admin_user] = lambda: SimpleNamespace(
        id="admin-1"
    )
    return TestClient(app), db


def test_a_key_of_another_tenant_is_active_at_once(setup):
    client, db = setup
    got = client.post(
        "/admin/api-clients",
        json={"user_id": "E1", "name": "a", "tenant": "partner"},
    )
    assert got.status_code == 201
    assert got.json()["client"]["status"] == "active"
    assert got.json()["api_key"].startswith("pas_")
    assert db.rows[0].tenant == "partner"


def test_the_tenant_must_be_named(setup):
    client, _ = setup
    got = client.post(
        "/admin/api-clients", json={"user_id": "E1", "name": "a"}
    )
    assert got.status_code == 422


def test_our_tenant_only_on_purpose(setup):
    client, _ = setup
    refused = client.post(
        "/admin/api-clients",
        json={"user_id": "E1", "name": "a", "tenant": "ours"},
    )
    assert refused.status_code == 422
    ok = client.post(
        "/admin/api-clients",
        json={
            "user_id": "E1",
            "name": "a",
            "tenant": "ours",
            "own_tenant": True,
        },
    )
    assert ok.status_code == 201 and ok.json()["client"]["status"] == "active"


@pytest.mark.parametrize("tenant", ["dlq", "work"])
def test_reserved_tenants_are_refused(setup, tenant):
    client, _ = setup
    got = client.post(
        "/admin/api-clients",
        json={"user_id": "E1", "name": "a", "tenant": tenant},
    )
    assert got.status_code == 422


def test_there_is_no_activation_step(setup):
    client, _ = setup
    issued = client.post(
        "/admin/api-clients",
        json={"user_id": "E1", "name": "a", "tenant": "partner"},
    ).json()
    got = client.post(f"/admin/api-clients/{issued['client']['id']}/activate")
    assert got.status_code in {404, 405}


@pytest.fixture
def told(monkeypatch):
    """Tenants pr-batch is told to turn off (disable-by-tenant)."""
    tenants: list[str] = []

    async def tell(services, tenant):
        tenants.append(tenant)
        return True

    monkeypatch.setattr(router, "tell_batch_tenant", tell)
    return tenants


def test_revoking_a_tenant_revokes_all_its_keys(setup, monkeypatch, told):
    client, db = setup
    forgotten = []
    monkeypatch.setattr(api_clients, "forget", forgotten.append)
    for name, tenant in [("a", "partner"), ("b", "partner"), ("c", "other")]:
        client.post(
            "/admin/api-clients",
            json={"user_id": "E1", "name": name, "tenant": tenant},
        )
    got = client.post("/admin/api-clients/tenants/partner/revoke")
    assert got.json() == {
        "tenant": "partner",
        "revoked": 2,
        "batches_disabled": True,
        "batches_disable_pending": False,
    }
    assert [r.status for r in db.rows] == ["revoked", "revoked", "active"]
    assert all(r.revoked_at for r in db.rows[:2])
    assert len(forgotten) == 2
    # pr-batch turns the tenant's batches off
    assert told == ["partner"]
    again = client.post("/admin/api-clients/tenants/partner/revoke")
    assert again.json()["revoked"] == 0


def test_a_failed_tenant_disable_is_left_for_the_worker(setup, monkeypatch):
    client, db = setup

    async def down(services, tenant):
        return False

    monkeypatch.setattr(router, "tell_batch_tenant", down)
    client.post(
        "/admin/api-clients",
        json={"user_id": "E1", "name": "a", "tenant": "partner"},
    )
    got = client.post("/admin/api-clients/tenants/partner/revoke").json()
    assert (got["batches_disabled"], got["batches_disable_pending"]) == (
        False,
        True,
    )
    assert db.rows[0].batches_disable_pending is True


def test_batches_stop_when_the_last_key_of_a_tenant_goes(setup, told):
    client, _ = setup
    ids = [
        client.post(
            "/admin/api-clients",
            json={"user_id": "E1", "name": name, "tenant": "partner"},
        ).json()["client"]["id"]
        for name in ("a", "b")
    ]
    client.post(f"/admin/api-clients/{ids[0]}/revoke")
    assert told == []  # the tenant still has an active key
    got = client.post(f"/admin/api-clients/{ids[1]}/revoke")
    assert got.status_code == 200
    assert told == ["partner"]


def test_our_own_tenant_keeps_its_batches(setup, told):
    client, _ = setup
    client.post(
        "/admin/api-clients",
        json={
            "user_id": "E1",
            "name": "a",
            "tenant": "ours",
            "own_tenant": True,
        },
    )
    got = client.post("/admin/api-clients/tenants/ours/revoke").json()
    assert got["revoked"] == 1 and got["batches_disabled"] is False
    assert told == []


def test_a_key_is_standard_unless_issued_as_master(setup):
    client, db = setup
    standard = client.post(
        "/admin/api-clients",
        json={"user_id": "E1", "name": "a", "tenant": "partner"},
    )
    assert standard.json()["client"]["kind"] == "standard"
    master = client.post(
        "/admin/api-clients",
        json={
            "user_id": "E1",
            "name": "b",
            "tenant": "partner",
            "kind": "master",
        },
    )
    assert master.status_code == 201
    assert master.json()["client"]["kind"] == "master"
    assert [r.kind for r in db.rows] == ["standard", "master"]
    other = client.post(
        "/admin/api-clients",
        json={
            "user_id": "E1",
            "name": "c",
            "tenant": "partner",
            "kind": "admin",
        },
    )
    assert other.status_code == 422


def test_reissue_gives_a_new_key_and_ends_the_old_one(setup):
    client, db = setup
    issued = client.post(
        "/admin/api-clients",
        json={
            "user_id": "E1",
            "name": "a",
            "tenant": "partner",
            "kind": "master",
        },
    ).json()
    old_key = issued["api_key"]
    old_hash = db.rows[0].key_sha256
    api_clients._cache[old_hash] = (float("inf"), object())
    again = client.post(f"/admin/api-clients/{issued['client']['id']}/reissue")
    assert again.status_code == 200
    body = again.json()
    assert body["api_key"].startswith("pas_") and body["api_key"] != old_key
    row = db.rows[0]
    assert row.key_sha256 == api_clients.digest(body["api_key"])
    assert (row.name, row.tenant, row.kind, row.status) == (
        "a",
        "partner",
        "master",
        "active",
    )
    assert (
        body["client"]["key_prefix"] == body["api_key"][: len(row.key_prefix)]
    )
    assert old_hash not in api_clients._cache  # refused at once here


def test_a_revoked_or_unknown_key_is_not_reissued(setup):
    client, db = setup
    issued = client.post(
        "/admin/api-clients",
        json={"user_id": "E1", "name": "a", "tenant": "partner"},
    ).json()
    cid = issued["client"]["id"]
    client.post(f"/admin/api-clients/{cid}/revoke")
    assert client.post(f"/admin/api-clients/{cid}/reissue").status_code == 409
    assert client.post("/admin/api-clients/nope/reissue").status_code == 404


def test_a_key_is_issued_to_one_user(setup):
    client, db = setup
    # no owner, no key: who a keyed request is made by is the key's owner
    none = client.post(
        "/admin/api-clients", json={"name": "a", "tenant": "partner"}
    )
    assert none.status_code == 422
    bad = client.post(
        "/admin/api-clients",
        json={"name": "a", "tenant": "partner", "user_id": "nobody"},
    )
    assert bad.status_code == 422 and not db.rows
    got = client.post(
        "/admin/api-clients",
        json={"name": "a", "tenant": "partner", "user_id": "E1"},
    )
    assert got.status_code == 201
    assert got.json()["client"]["owner_user_id"] == "e1"
    assert db.rows[0].owner_user_id == "e1"
    # a new key of the same client is the same person's
    again = client.post(f"/admin/api-clients/{db.rows[0].id}/reissue")
    assert again.json()["client"]["owner_user_id"] == "e1"


def test_a_key_from_before_owners_is_not_reissued(setup):
    client, db = setup
    issued = client.post(
        "/admin/api-clients",
        json={"name": "a", "tenant": "partner", "user_id": "E1"},
    ).json()
    db.rows[0].owner_user_id = None
    cid = issued["client"]["id"]
    assert client.post(f"/admin/api-clients/{cid}/reissue").status_code == 409
