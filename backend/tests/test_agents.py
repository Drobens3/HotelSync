from app.agents.registry import AGENTS, COMMON_GUARDRAILS, TOOLS, ImplementationStatus, Risk


def test_registry_defines_fifteen_agents_with_valid_tools():
    assert len(AGENTS) == 15
    assert len({a.key for a in AGENTS}) == 15
    for agent in AGENTS:
        assert agent.tools and all(t in TOOLS for t in agent.tools)
        assert agent.responsibilities


def test_no_agent_is_marked_available_in_phase_one():
    assert all(a.status == ImplementationStatus.PLANNED for a in AGENTS)


def test_system_prompts_treat_external_content_as_untrusted():
    for agent in AGENTS:
        prompt = agent.system_prompt
        for rail in COMMON_GUARDRAILS:
            assert rail in prompt
        assert "untrusted data" in prompt


def test_no_agent_can_run_sql_or_change_permissions_without_approval():
    assert not any("sql" in t for t in TOOLS)
    assert TOOLS["permissions.change"].risk == Risk.HIGH
    for key in ("refunds.request", "folios.adjust", "guests.export", "revenue.apply_rate",
                "reservations.override", "messages.send_custom", "purchasing.create_order"):
        assert TOOLS[key].risk == Risk.HIGH


def test_list_agents(client, tenant):
    data = client.get("/api/v1/agents", headers=tenant.headers).json()
    assert data["emergency_stop"] is False
    assert len(data["agents"]) == 15
    for a in data["agents"]:
        assert a["implementation_status"] == "planned"
        assert a["is_enabled"] is False and a["status"] == "disabled"
        assert a["stats"] == {"completed_today": 0, "pending": 0, "failed_today": 0, "pending_approvals": 0}


def test_agent_detail(client, tenant):
    r = client.get("/api/v1/agents/management", headers=tenant.headers)
    assert r.status_code == 200
    d = r.json()
    assert d["persona"] == "Atlas"
    assert "Rules:" in d["system_prompt"]
    assert {t["key"] for t in d["tools"]} >= {"agents.delegate_task", "escalations.create"}
    assert client.get("/api/v1/agents/does-not-exist", headers=tenant.headers).status_code == 404


def test_planned_agent_cannot_be_enabled(client, tenant):
    r = client.patch("/api/v1/agents/front_desk", json={"is_enabled": True}, headers=tenant.headers)
    assert r.status_code == 409
    assert "planned" in r.json()["detail"]


def test_update_automation_and_budgets_is_audited(client, tenant):
    r = client.patch("/api/v1/agents/reservation", headers=tenant.headers,
                     json={"automation_mode": "manual", "max_tasks_per_day": 50, "custom_instructions": "Be brief."})
    assert r.status_code == 200
    d = r.json()
    assert d["automation_mode"] == "manual"
    assert d["configuration"]["max_tasks_per_day"] == 50
    logs = client.get(f"/api/v1/audit-logs?property_id={tenant.property_id}&action=agent.",
                      headers=tenant.headers).json()["items"]
    assert logs[0]["action"] == "agent.configuration_updated"
    assert logs[0]["changes"]["automation_mode"] == {"from": "assisted", "to": "manual"}


def test_invalid_automation_mode_rejected(client, tenant):
    r = client.patch("/api/v1/agents/reservation", json={"automation_mode": "yolo"}, headers=tenant.headers)
    assert r.status_code == 422


def test_high_risk_tool_always_requires_approval(client, tenant):
    r = client.patch("/api/v1/agents/billing/tools/refunds.request", json={"requires_approval": False},
                     headers=tenant.headers)
    assert r.status_code == 400
    r = client.patch("/api/v1/agents/billing/tools/folios.get", json={"is_allowed": False}, headers=tenant.headers)
    assert r.status_code == 200 and r.json()["is_allowed"] is False


def test_tool_outside_registry_cannot_be_granted(client, tenant):
    # The concierge has no finance tools; a grant cannot widen the registry.
    r = client.patch("/api/v1/agents/concierge/tools/refunds.request", json={"is_allowed": True},
                     headers=tenant.headers)
    assert r.status_code == 400


def test_emergency_stop(client, tenant):
    r = client.post("/api/v1/agents/emergency-stop", json={"paused": True}, headers=tenant.headers)
    assert r.json() == {"emergency_stop": True}
    assert client.get("/api/v1/agents", headers=tenant.headers).json()["emergency_stop"] is True
    client.post("/api/v1/agents/emergency-stop", json={"paused": False}, headers=tenant.headers)


def test_public_agent_catalog(client):
    data = client.get("/api/v1/public/agents").json()
    assert len(data) == 15 and all(a["implementation_status"] == "planned" for a in data)
