from tests.conftest import add_user, login, set_plan


def test_property_limit_enforced_by_plan(client, tenant):
    # New organizations start on the first plan (Starter: 1 property).
    body = {"name": "Second Hotel", "code": "SEC", "timezone": "Europe/Lisbon", "currency": "EUR"}
    r = client.post("/api/v1/properties", json=body, headers={"Authorization": f"Bearer {tenant.token}"})
    assert r.status_code == 402


def test_create_and_update_property(client, admin_db, tenant):
    set_plan(admin_db, tenant, "professional")
    h = {"Authorization": f"Bearer {tenant.token}"}
    body = {"name": "Harbor Inn", "code": "harbor", "timezone": "America/Chicago", "currency": "USD",
            "property_type": "boutique", "city": "Chicago", "country": "US"}
    r = client.post("/api/v1/properties", json=body, headers=h)
    assert r.status_code == 201, r.text
    prop = r.json()
    assert prop["code"] == "HARBOR" and prop["business_date"] is not None
    # Provisioned with all 15 agents.
    agents = client.get("/api/v1/agents", headers={**h, "X-Property-Id": prop["id"]}).json()["agents"]
    assert len(agents) == 15
    assert client.post("/api/v1/properties", json=body, headers=h).status_code == 409
    r = client.patch(f"/api/v1/properties/{prop['id']}", json={"name": "Harbor Inn & Suites"}, headers=h)
    assert r.status_code == 200 and r.json()["name"] == "Harbor Inn & Suites"
    logs = client.get(f"/api/v1/audit-logs?property_id={prop['id']}", headers=h).json()["items"]
    assert {"property.created", "property.updated"} <= {entry["action"] for entry in logs}


def test_property_validation(client, tenant):
    h = {"Authorization": f"Bearer {tenant.token}"}
    r = client.post("/api/v1/properties", json={"name": "X", "code": "!!", "timezone": "Nowhere/City"}, headers=h)
    assert r.status_code == 422


def test_front_desk_employee_permissions(client, admin_db, tenant):
    email = add_user(admin_db, tenant, "front_desk_employee")
    token = login(client, email)
    h = {"Authorization": f"Bearer {token}", "X-Property-Id": tenant.property_id}
    assert client.get("/api/v1/dashboard/kpis", headers=h).status_code == 200
    assert client.get("/api/v1/agents", headers=h).status_code == 200
    assert client.patch("/api/v1/agents/front_desk", json={"automation_mode": "manual"}, headers=h).status_code == 403
    assert client.post("/api/v1/properties", json={"name": "N", "code": "NN"}, headers=h).status_code == 403
    assert client.get("/api/v1/audit-logs", headers=h).status_code == 403
    # Sees only the property it was granted.
    props = client.get("/api/v1/properties", headers=h).json()
    assert [p["id"] for p in props] == [tenant.property_id]


def test_housekeeping_employee_cannot_view_dashboard(client, admin_db, tenant):
    email = add_user(admin_db, tenant, "housekeeping_employee")
    h = {"Authorization": f"Bearer {login(client, email)}", "X-Property-Id": tenant.property_id}
    assert client.get("/api/v1/dashboard/kpis", headers=h).status_code == 403
    assert client.get("/api/v1/rooms", headers=h).status_code == 200


def test_read_only_analyst(client, admin_db, tenant):
    email = add_user(admin_db, tenant, "read_only_analyst", property_scoped=False)
    h = {"Authorization": f"Bearer {login(client, email)}", "X-Property-Id": tenant.property_id}
    assert client.get("/api/v1/dashboard/charts", headers=h).status_code == 200
    assert client.get("/api/v1/agents/analytics", headers=h).status_code == 200
    assert client.patch("/api/v1/agents/analytics", json={"automation_mode": "manual"}, headers=h).status_code == 403
    assert client.patch(f"/api/v1/properties/{tenant.property_id}", json={"name": "Nope"}, headers=h
                        ).status_code == 403


def test_missing_property_header(client, tenant):
    r = client.get("/api/v1/dashboard/kpis", headers={"Authorization": f"Bearer {tenant.token}"})
    assert r.status_code == 400
