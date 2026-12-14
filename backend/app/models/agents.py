"""AI agent persistence.

Agent *definitions* (name, prompt, tools) live in code (app/agents/registry.py)
so they are versioned and reviewed. These tables hold each property's
configuration of those agents and everything the agents do.
"""

import uuid
from datetime import datetime

from sqlalchemy import BigInteger, Boolean, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.dialects.postgresql import UUID as PGUUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.base import PropertyScoped, Timestamps, UUIDPk, enum_check
from app.models.enums import AgentStatus, AgentTaskStatus, ApprovalStatus, AutomationMode


class AIAgent(UUIDPk, Timestamps, PropertyScoped, Base):
    __tablename__ = "ai_agents"
    __table_args__ = (
        UniqueConstraint("property_id", "agent_key", name="uq_ai_agents_property_key"),
        enum_check("status", AgentStatus, "ck_ai_agents_status"),
        enum_check("automation_mode", AutomationMode, "ck_ai_agents_mode"),
    )

    agent_key: Mapped[str] = mapped_column(String(50))
    display_name: Mapped[str] = mapped_column(String(100))
    is_enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    status: Mapped[str] = mapped_column(String(20), default=AgentStatus.DISABLED)
    automation_mode: Mapped[str] = mapped_column(String(20), default=AutomationMode.ASSISTED)
    last_activity_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    configuration: Mapped["AIAgentConfiguration"] = relationship(back_populates="agent", uselist=False)
    permissions: Mapped[list["AIAgentPermission"]] = relationship(back_populates="agent")


class AIAgentConfiguration(UUIDPk, Timestamps, PropertyScoped, Base):
    __tablename__ = "ai_agent_configurations"

    agent_id: Mapped[uuid.UUID] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("ai_agents.id", ondelete="CASCADE"), unique=True
    )
    max_tasks_per_day: Mapped[int] = mapped_column(Integer, default=200)
    max_tokens_per_day: Mapped[int] = mapped_column(Integer, default=200_000)
    max_cost_per_day_minor: Mapped[int] = mapped_column(BigInteger, default=1_000)
    execution_timeout_seconds: Mapped[int] = mapped_column(Integer, default=60)
    max_retries: Mapped[int] = mapped_column(Integer, default=2)
    escalation_user_id: Mapped[uuid.UUID | None] = mapped_column(PGUUID(as_uuid=True), ForeignKey("users.id"))
    custom_instructions: Mapped[str | None] = mapped_column(Text)
    settings: Mapped[dict] = mapped_column(JSONB, default=dict)

    agent: Mapped[AIAgent] = relationship(back_populates="configuration")


class AIAgentPermission(UUIDPk, Timestamps, PropertyScoped, Base):
    """Per-property grant of one tool to one agent. The backend checks this row
    (plus the tool's risk level) before any tool executes."""

    __tablename__ = "ai_agent_permissions"
    __table_args__ = (UniqueConstraint("agent_id", "tool_key", name="uq_ai_agent_permissions_tool"),)

    agent_id: Mapped[uuid.UUID] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("ai_agents.id", ondelete="CASCADE"), index=True
    )
    tool_key: Mapped[str] = mapped_column(String(80))
    is_allowed: Mapped[bool] = mapped_column(Boolean, default=True)
    requires_approval: Mapped[bool] = mapped_column(Boolean, default=True)

    agent: Mapped[AIAgent] = relationship(back_populates="permissions")


class AIAgentTask(UUIDPk, Timestamps, PropertyScoped, Base):
    __tablename__ = "ai_agent_tasks"
    __table_args__ = (
        enum_check("status", AgentTaskStatus, "ck_ai_agent_tasks_status"),
        UniqueConstraint("property_id", "idempotency_key", name="uq_ai_agent_tasks_idempotency"),
    )

    agent_id: Mapped[uuid.UUID] = mapped_column(PGUUID(as_uuid=True), ForeignKey("ai_agents.id"), index=True)
    parent_task_id: Mapped[uuid.UUID | None] = mapped_column(PGUUID(as_uuid=True), ForeignKey("ai_agent_tasks.id"))
    title: Mapped[str] = mapped_column(String(255))
    input: Mapped[dict] = mapped_column(JSONB, default=dict)
    output: Mapped[dict | None] = mapped_column(JSONB)
    status: Mapped[str] = mapped_column(String(20), default=AgentTaskStatus.QUEUED)
    error: Mapped[str | None] = mapped_column(Text)
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    idempotency_key: Mapped[str | None] = mapped_column(String(120))
    requested_by_user_id: Mapped[uuid.UUID | None] = mapped_column(PGUUID(as_uuid=True), ForeignKey("users.id"))
    is_simulated: Mapped[bool] = mapped_column(Boolean, default=False)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class AIAgentActivityLog(UUIDPk, PropertyScoped, Base):
    __tablename__ = "ai_agent_activity_logs"

    agent_id: Mapped[uuid.UUID] = mapped_column(PGUUID(as_uuid=True), ForeignKey("ai_agents.id"), index=True)
    task_id: Mapped[uuid.UUID | None] = mapped_column(PGUUID(as_uuid=True), ForeignKey("ai_agent_tasks.id"))
    level: Mapped[str] = mapped_column(String(10), default="info")
    event: Mapped[str] = mapped_column(String(60))
    message: Mapped[str] = mapped_column(Text)
    data: Mapped[dict] = mapped_column(JSONB, default=dict)
    is_simulated: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)


class AIAgentApproval(UUIDPk, Timestamps, PropertyScoped, Base):
    __tablename__ = "ai_agent_approvals"
    __table_args__ = (enum_check("status", ApprovalStatus, "ck_ai_agent_approvals_status"),)

    agent_id: Mapped[uuid.UUID] = mapped_column(PGUUID(as_uuid=True), ForeignKey("ai_agents.id"), index=True)
    task_id: Mapped[uuid.UUID | None] = mapped_column(PGUUID(as_uuid=True), ForeignKey("ai_agent_tasks.id"))
    tool_key: Mapped[str] = mapped_column(String(80))
    summary: Mapped[str] = mapped_column(String(500))
    proposed_action: Mapped[dict] = mapped_column(JSONB, default=dict)
    risk_level: Mapped[str] = mapped_column(String(10), default="high")
    status: Mapped[str] = mapped_column(String(20), default=ApprovalStatus.PENDING)
    decided_by_user_id: Mapped[uuid.UUID | None] = mapped_column(PGUUID(as_uuid=True), ForeignKey("users.id"))
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    decision_note: Mapped[str | None] = mapped_column(Text)
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class AIUsageRecord(UUIDPk, PropertyScoped, Base):
    __tablename__ = "ai_usage_records"

    agent_id: Mapped[uuid.UUID | None] = mapped_column(PGUUID(as_uuid=True), ForeignKey("ai_agents.id"), index=True)
    task_id: Mapped[uuid.UUID | None] = mapped_column(PGUUID(as_uuid=True), ForeignKey("ai_agent_tasks.id"))
    provider: Mapped[str] = mapped_column(String(30))
    model: Mapped[str] = mapped_column(String(80))
    input_tokens: Mapped[int] = mapped_column(Integer, default=0)
    output_tokens: Mapped[int] = mapped_column(Integer, default=0)
    cost_minor: Mapped[int] = mapped_column(BigInteger, default=0)
    is_simulated: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)
