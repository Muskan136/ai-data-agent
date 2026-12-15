import io
from types import SimpleNamespace as NS

import pytest
from fastapi.testclient import TestClient

from app import main
from app.main import app

client = TestClient(app)


@pytest.fixture()
def auth():
    r = client.post("/api/auth/demo").json()
    return {"Authorization": "Bearer " + r["token"]}


def test_requires_auth():
    assert client.get("/api/datasets").status_code == 401


def test_signup_login_flow():
    assert client.post("/api/auth/signup", json={"username": "muskan", "password": "secret1"}).status_code == 200
    assert client.post("/api/auth/signup", json={"username": "muskan", "password": "secret1"}).status_code == 400
    assert client.post("/api/auth/login", json={"username": "muskan", "password": "bad-pass"}).status_code == 400
    assert client.post("/api/auth/login", json={"username": "muskan", "password": "secret1"}).status_code == 200


def test_sample_dataset_profile_and_insights(auth):
    ds = client.get("/api/datasets", headers=auth).json()
    assert ds and ds[0]["name"].startswith("Wine")
    did = ds[0]["id"]
    p = client.get(f"/api/datasets/{did}", headers=auth).json()
    assert p["rows"] == 178 and p["corr"] and len(p["columns"]) == 14
    r = client.get(f"/api/datasets/{did}/insights", params={"target": "cultivar"}, headers=auth).json()
    assert r["model"]["task"] == "classification" and r["model"]["cv_scores"][r["model"]["best_model"]] > 0.8
    assert "<table>" in client.get(f"/api/datasets/{did}/report", params={"target": "cultivar"}, headers=auth).text
    assert client.get(f"/api/datasets/{did}/insights", params={"target": "nope"}, headers=auth).status_code == 400


def test_upload_validation_and_isolation(auth):
    bad = client.post("/api/datasets", files={"file": ("x.csv", b"a\n1\n")}, headers=auth)
    assert bad.status_code == 400
    csv = "a,b\n" + "\n".join(f"{i},{i * 2}" for i in range(30))
    ok = client.post("/api/datasets", files={"file": ("t.csv", csv.encode())}, headers=auth)
    assert ok.status_code == 200
    other = {"Authorization": "Bearer " + client.post("/api/auth/demo").json()["token"]}
    assert client.get(f"/api/datasets/{ok.json()['id']}", headers=other).status_code == 404  # users can't see each other's data


def test_chat_persists_and_needs_key(auth, monkeypatch):
    did = client.get("/api/datasets", headers=auth).json()[0]["id"]
    assert client.post(f"/api/datasets/{did}/chat", json={"message": "hi"}, headers=auth).status_code == 400
    steps = iter([NS(stop_reason="tool_use", content=[NS(type="tool_use", id="1", name="describe_data", input={})]),
                  NS(stop_reason="end_turn", content=[NS(type="text", text="178 rows.")])])
    monkeypatch.setattr(main, "make_client", lambda key: NS(messages=NS(create=lambda **kw: next(steps))))
    r = client.post(f"/api/datasets/{did}/chat", json={"message": "overview"}, headers={**auth, "X-API-Key": "k"}).json()
    assert r["answer"] == "178 rows." and r["trace"][0]["tool"] == "describe_data"
    conv = client.get(f"/api/conversations/{r['conversation_id']}", headers=auth).json()
    assert [m["role"] for m in conv["messages"]] == ["user", "assistant"]
