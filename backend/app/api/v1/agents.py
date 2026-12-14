"""AI Agent Control Center API: agent definitions merged with each property's
configuration, statistics and history."""

from datetime import UTC, datetime
from typing import Literal
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.agents.registry import AGENTS, AGENTS_BY_KEY, TOOLS, AgentDefinition, ImplementationStatus, Risk
from app.api.deps import PropertyContext, require_property_permission
from app.models import (
    AIAgent,
    AIAgentActivityLog,
    AIAgentApproval,
    AIAgentConfiguration,
    AIAgentPermission,
    AIAgentTask,
    AIUsageRecord,
    PropertySettings,
)
from app.models.enums import AgentTaskStatus, ApprovalStatus, AutomationMode
from app.services.audit import record_audit
from app.services.provisioning import provision_agents

router = APIRouter(prefix="/agents", tags=["ai-agents"])


def _definition(d: AgentDefinition) -> dict:
    return {
        "key": d.key,
        "name": d.name,
        "persona": d.persona,
        "department": d.department,
        "icon": d.icon,
        "description": d.description,
        "responsibilities": d.responsibilities,
        "implementation_status": d.status.value,
        "planned_phase": d.planned_phase,
    }


def _stats(db: Session, agent: AIAgent, tz: str) -> dict:
    day_start = datetime.combine(datetime.now(ZoneInfo(tz)).date(), datetime.min.time(), tzinfo=ZoneInfo(tz))
    row = db.execute(
        select(
            func.count().filter(AIAgentTask.status == AgentTaskStatus.COMPLETED,
                                AIAgentTask.completed_at >= day_start),
            func.count().filter(AIAgentTask.status.in_((AgentTaskStatus.QUEUED, AgentTaskStatus.RUNNING,
                                                        AgentTaskStatus.AWAITING_APPROVAL))),
            func.count().filter(AIAgentTask.status == AgentTaskStatus.FAILED, AIAgentTask.updated_at >= day_start),
        ).where(AIAgentTask.agent_id == agent.id)
    ).one()
    approvals = db.execute(
        select(func.count()).select_from(AIAgentApproval).where(
            AIAgentApproval.agent_id == agent.id, AIAgentApproval.status == ApprovalStatus.PENDING
        )
    ).scalar_one()
    return {"completed_today": row[0], "pending": row[1], "failed_today": row[2], "pending_approvals": approvals}


def _agent_out(ctx: PropertyContext, agent: AIAgent, paused: bool) -> dict:
    d = AGENTS_BY_KEY[agent.agent_key]
    return {
        **_definition(d),
        "id": str(agent.id),
        "is_enabled": agent.is_enabled,
        "status": "paused" if paused and agent.is_enabled else agent.status,
        "automation_mode": agent.automation_mode,
        "last_activity_at": agent.last_activity_at.isoformat() if agent.last_activity_at else None,
        "stats": _stats(ctx.db, agent, ctx.property.timezone),
    }


def _agents(ctx: PropertyContext) -> dict[str, AIAgent]:
    rows = ctx.db.execute(select(AIAgent).where(AIAgent.property_id == ctx.property_id)).scalars().all()
    if len(rows) < len(AGENTS):
        provision_agents(ctx.db, ctx.property)
        ctx.db.commit()
        rows = ctx.db.execute(select(AIAgent).where(AIAgent.property_id == ctx.property_id)).scalars().all()
    return {a.agent_key: a for a in rows}


def _settings(ctx: PropertyContext) -> PropertySettings | None:
    return ctx.db.execute(
        select(PropertySettings).where(PropertySettings.property_id == ctx.property_id)
    ).scalar_one_or_none()


def _get_agent(ctx: PropertyContext, key: str) -> AIAgent:
    if key not in AGENTS_BY_KEY:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Unknown agent")
    agent = _agents(ctx).get(key)
    if agent is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Unknown agent")
    return agent


@router.get("")
def list_agents(ctx: PropertyContext = Depends(require_property_permission("agents:view"))) -> dict:
    settings = _settings(ctx)
    paused = bool(settings and settings.ai_agents_paused)
    agents = _agents(ctx)
    return {
        "emergency_stop": paused,
        "can_manage": "agents:manage" in ctx.permissions,
        "agents": [_agent_out(ctx, agents[d.key], paused) for d in AGENTS if d.key in agents],
    }


@router.get("/tools")
def list_tools(ctx: PropertyContext = Depends(require_property_permission("agents:view"))) -> list[dict]:  # noqa: ARG001
    return [{"key": t.key, "description": t.description, "risk": t.risk.value} for t in TOOLS.values()]


@router.get("/{key}")
def get_agent(key: str, ctx: PropertyContext = Depends(require_property_permission("agents:view"))) -> dict:
    agent = _get_agent(ctx, key)
    d = AGENTS_BY_KEY[key]
    db = ctx.db
    settings = _settings(ctx)
    config = db.execute(
        select(AIAgentConfiguration).where(AIAgentConfiguration.agent_id == agent.id)
    ).scalar_one_or_none()
    grants = {p.tool_key: p for p in db.execute(
        select(AIAgentPermission).where(AIAgentPermission.agent_id == agent.id)
    ).scalars()}
    tasks = db.execute(
        select(AIAgentTask).where(AIAgentTask.agent_id == agent.id).order_by(AIAgentTask.created_at.desc()).limit(50)
    ).scalars().all()
    approvals = db.execute(
        select(AIAgentApproval).where(AIAgentApproval.agent_id == agent.id)
        .order_by(AIAgentApproval.created_at.desc()).limit(50)
    ).scalars().all()
    logs = db.execute(
        select(AIAgentActivityLog).where(AIAgentActivityLog.agent_id == agent.id)
        .order_by(AIAgentActivityLog.created_at.desc()).limit(100)
    ).scalars().all()
    usage = db.execute(
        select(func.coalesce(func.sum(AIUsageRecord.input_tokens), 0),
               func.coalesce(func.sum(AIUsageRecord.output_tokens), 0),
               func.coalesce(func.sum(AIUsageRecord.cost_minor), 0))
        .where(AIUsageRecord.agent_id == agent.id)
    ).one()
    totals = db.execute(
        select(func.count(), func.count().filter(AIAgentTask.status == AgentTaskStatus.COMPLETED),
               func.count().filter(AIAgentTask.status == AgentTaskStatus.FAILED))
        .where(AIAgentTask.agent_id == agent.id)
    ).one()

    def task_out(t: AIAgentTask) -> dict:
        return {"id": str(t.id), "title": t.title, "status": t.status, "error": t.error,
                "is_simulated": t.is_simulated, "created_at": t.created_at.isoformat(),
                "completed_at": t.completed_at.isoformat() if t.completed_at else None}

    return {
        **_agent_out(ctx, agent, bool(settings and settings.ai_agents_paused)),
        "system_prompt": d.system_prompt,
        "can_manage": "agents:manage" in ctx.permissions,
        "configuration": {
            "max_tasks_per_day": config.max_tasks_per_day if config else None,
            "max_tokens_per_day": config.max_tokens_per_day if config else None,
            "max_cost_per_day_minor": config.max_cost_per_day_minor if config else None,
            "execution_timeout_seconds": config.execution_timeout_seconds if config else None,
            "max_retries": config.max_retries if config else None,
            "custom_instructions": config.custom_instructions if config else None,
        },
        "tools": [
            {
                "key": t,
                "description": TOOLS[t].description,
                "risk": TOOLS[t].risk.value,
                "is_allowed": grants[t].is_allowed if t in grants else False,
                "requires_approval": grants[t].requires_approval if t in grants else True,
                "approval_locked": TOOLS[t].risk == Risk.HIGH,
            }
            for t in d.tools
        ],
        "current_tasks": [task_out(t) for t in tasks if t.status in ("queued", "running", "awaiting_approval")],
        "completed_tasks": [task_out(t) for t in tasks if t.status in ("completed", "failed", "cancelled")],
        "approvals": [
            {"id": str(a.id), "tool_key": a.tool_key, "summary": a.summary, "status": a.status,
             "risk_level": a.risk_level, "created_at": a.created_at.isoformat()}
            for a in approvals
        ],
        "activity": [
            {"id": str(log.id), "level": log.level, "event": log.event, "message": log.message,
             "is_simulated": log.is_simulated, "created_at": log.created_at.isoformat()}
            for log in logs
        ],
        "metrics": {
            "total_tasks": totals[0],
            "completed_tasks": totals[1],
            "failed_tasks": totals[2],
            "success_rate": round(totals[1] / totals[0], 4) if totals[0] else None,
            "input_tokens": int(usage[0]),
            "output_tokens": int(usage[1]),
            "cost_minor": int(usage[2]),
        },
    }


class AgentUpdate(BaseModel):
    is_enabled: bool | None = None
    automation_mode: Literal["manual", "assisted", "autonomous"] | None = None
    max_tasks_per_day: int | None = Field(default=None, ge=0, le=100_000)
    max_tokens_per_day: int | None = Field(default=None, ge=0, le=100_000_000)
    max_cost_per_day_minor: int | None = Field(default=None, ge=0, le=100_000_000)
    execution_timeout_seconds: int | None = Field(default=None, ge=5, le=900)
    max_retries: int | None = Field(default=None, ge=0, le=10)
    custom_instructions: str | None = Field(default=None, max_length=4000)


@router.patch("/{key}")
def update_agent(
    key: str, body: AgentUpdate, request: Request,
    ctx: PropertyContext = Depends(require_property_permission("agents:manage")),
) -> dict:
    agent = _get_agent(ctx, key)
    definition = AGENTS_BY_KEY[key]
    data = body.model_dump(exclude_unset=True)
    changes: dict = {}
    if "is_enabled" in data and data["is_enabled"] != agent.is_enabled:
        if data["is_enabled"] and definition.status == ImplementationStatus.PLANNED:
            raise HTTPException(
                status.HTTP_409_CONFLICT,
                f"{definition.name} is planned for Phase {definition.planned_phase} and cannot be enabled yet.",
            )
        changes["is_enabled"] = {"from": agent.is_enabled, "to": data["is_enabled"]}
        agent.is_enabled = data["is_enabled"]
        agent.status = "idle" if agent.is_enabled else "disabled"
    if "automation_mode" in data and data["automation_mode"] != agent.automation_mode:
        changes["automation_mode"] = {"from": agent.automation_mode, "to": data["automation_mode"]}
        agent.automation_mode = AutomationMode(data["automation_mode"])
    config = ctx.db.execute(
        select(AIAgentConfiguration).where(AIAgentConfiguration.agent_id == agent.id)
    ).scalar_one()
    for field in ("max_tasks_per_day", "max_tokens_per_day", "max_cost_per_day_minor",
                  "execution_timeout_seconds", "max_retries", "custom_instructions"):
        if field in data and data[field] != getattr(config, field):
            if data[field] is None and field != "custom_instructions":
                continue
            changes[field] = {"from": getattr(config, field), "to": data[field]}
            setattr(config, field, data[field])
    if changes:
        record_audit(ctx.db, organization_id=ctx.org_id, property_id=ctx.property_id,
                     action="agent.configuration_updated", entity_type="ai_agent", entity_id=key,
                     actor_user_id=ctx.user.id, changes=changes, request=request)
    ctx.db.commit()
    return get_agent(key, ctx)


class ToolPermissionUpdate(BaseModel):
    is_allowed: bool | None = None
    requires_approval: bool | None = None


@router.patch("/{key}/tools/{tool_key}")
def update_tool_permission(
    key: str, tool_key: str, body: ToolPermissionUpdate, request: Request,
    ctx: PropertyContext = Depends(require_property_permission("agents:manage")),
) -> dict:
    agent = _get_agent(ctx, key)
    if tool_key not in AGENTS_BY_KEY[key].tools:
        # Grants can only narrow the registry; tools outside it can never be granted.
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "This tool is not available to this agent")
    if body.requires_approval is False and TOOLS[tool_key].risk == Risk.HIGH:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "High-risk tools always require human approval")
    perm = ctx.db.execute(
        select(AIAgentPermission).where(AIAgentPermission.agent_id == agent.id, AIAgentPermission.tool_key == tool_key)
    ).scalar_one_or_none()
    if perm is None:
        perm = AIAgentPermission(organization_id=ctx.org_id, property_id=ctx.property_id, agent_id=agent.id,
                                 tool_key=tool_key, is_allowed=False, requires_approval=True)
        ctx.db.add(perm)
    changes = {}
    for field in ("is_allowed", "requires_approval"):
        value = getattr(body, field)
        if value is not None and value != getattr(perm, field):
            changes[field] = {"from": getattr(perm, field), "to": value}
            setattr(perm, field, value)
    if changes:
        record_audit(ctx.db, organization_id=ctx.org_id, property_id=ctx.property_id,
                     action="agent.tool_permission_updated", entity_type="ai_agent", entity_id=key,
                     actor_user_id=ctx.user.id, changes={"tool": tool_key, **changes}, request=request)
    ctx.db.commit()
    return {"tool_key": tool_key, "is_allowed": perm.is_allowed, "requires_approval": perm.requires_approval}


class EmergencyStop(BaseModel):
    paused: bool


@router.post("/emergency-stop")
def emergency_stop(
    body: EmergencyStop, request: Request,
    ctx: PropertyContext = Depends(require_property_permission("agents:manage")),
) -> dict:
    """Pause (or resume) every agent at this property. The agent runtime checks
    this flag before executing any task."""
    settings = _settings(ctx)
    if settings is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Property settings missing")
    if settings.ai_agents_paused != body.paused:
        settings.ai_agents_paused = body.paused
        record_audit(ctx.db, organization_id=ctx.org_id, property_id=ctx.property_id,
                     action="agents.emergency_stop" if body.paused else "agents.resumed",
                     entity_type="property", entity_id=ctx.property_id, actor_user_id=ctx.user.id,
                     changes={"paused": body.paused, "at": datetime.now(UTC).isoformat()}, request=request)
    ctx.db.commit()
    return {"emergency_stop": settings.ai_agents_paused}
