"""Creates everything a new property needs: settings, an open business date and
its (disabled) AI agent configurations with default tool permissions."""

from datetime import date, datetime
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.agents.registry import AGENTS, TOOLS, ImplementationStatus
from app.models import (
    AIAgent,
    AIAgentConfiguration,
    AIAgentPermission,
    HotelBusinessDate,
    Property,
    PropertySettings,
)
from app.models.enums import AgentStatus, AutomationMode


def property_today(prop: Property) -> date:
    return datetime.now(ZoneInfo(prop.timezone)).date()


def provision_property(db: Session, prop: Property) -> None:
    db.flush()
    if db.execute(select(PropertySettings).where(PropertySettings.property_id == prop.id)).first() is None:
        db.add(PropertySettings(organization_id=prop.organization_id, property_id=prop.id))
    if db.execute(select(HotelBusinessDate).where(HotelBusinessDate.property_id == prop.id)).first() is None:
        db.add(HotelBusinessDate(
            organization_id=prop.organization_id, property_id=prop.id, business_date=property_today(prop)
        ))
    provision_agents(db, prop)


def provision_agents(db: Session, prop: Property) -> None:
    existing = set(db.execute(select(AIAgent.agent_key).where(AIAgent.property_id == prop.id)).scalars())
    for definition in AGENTS:
        if definition.key in existing:
            continue
        available = definition.status == ImplementationStatus.AVAILABLE
        agent = AIAgent(
            organization_id=prop.organization_id,
            property_id=prop.id,
            agent_key=definition.key,
            display_name=definition.name,
            is_enabled=False,
            status=AgentStatus.IDLE if available else AgentStatus.DISABLED,
            automation_mode=AutomationMode.ASSISTED,
        )
        db.add(agent)
        db.flush()
        db.add(AIAgentConfiguration(organization_id=prop.organization_id, property_id=prop.id, agent_id=agent.id))
        for tool_key in definition.tools:
            db.add(AIAgentPermission(
                organization_id=prop.organization_id,
                property_id=prop.id,
                agent_id=agent.id,
                tool_key=tool_key,
                is_allowed=True,
                requires_approval=TOOLS[tool_key].requires_approval_by_default,
            ))
