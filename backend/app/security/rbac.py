"""Role and permission definitions (single source of truth).

`sync_rbac()` upserts these into the roles / permissions / role_permissions
tables; it runs from migrations and from the seed script.
"""

from sqlalchemy import text
from sqlalchemy.engine import Connection

PERMISSIONS: dict[str, str] = {
    "dashboard:view": "View the operational dashboard",
    "organization:manage": "Edit organization profile and branding",
    "properties:view": "View properties",
    "properties:manage": "Create and edit properties",
    "users:view": "View users and roles",
    "users:manage": "Invite users and change their roles",
    "subscription:manage": "Change the HotelSync subscription",
    "rooms:view": "View rooms and room types",
    "rooms:manage": "Edit rooms, room types and rates",
    "guests:view": "View guest profiles",
    "guests:manage": "Create and edit guest profiles",
    "guests:export": "Export guest personal data",
    "reservations:view": "View reservations",
    "reservations:manage": "Create, modify and cancel reservations",
    "frontdesk:operate": "Check guests in and out, assign and move rooms",
    "housekeeping:view": "View housekeeping status and tasks",
    "housekeeping:manage": "Assign and update housekeeping tasks",
    "maintenance:view": "View maintenance tickets",
    "maintenance:manage": "Create and update maintenance tickets",
    "finance:view": "View folios, payments and financial reports",
    "finance:manage": "Post charges and payments",
    "finance:approve": "Approve refunds, discounts and write-offs",
    "revenue:view": "View revenue analytics",
    "revenue:manage": "Change rates and pricing",
    "reports:view": "View and export reports",
    "agents:view": "View AI agents and their activity",
    "agents:manage": "Configure AI agents, automation and tool permissions",
    "agents:use": "Send instructions to AI agents",
    "approvals:decide": "Approve or reject AI agent actions",
    "audit:view": "View audit and activity logs",
    "settings:manage": "Change property settings and integrations",
}

ALL = list(PERMISSIONS)
VIEW_ALL = [p for p in ALL if p.endswith(":view")]

ROLES: dict[str, dict] = {
    "platform_super_admin": {
        "name": "Platform Super Admin",
        "scope": "platform",
        "description": "HotelSync staff with platform-wide administration rights.",
        "permissions": ALL,
    },
    "organization_owner": {
        "name": "Organization Owner",
        "scope": "organization",
        "description": "Full control of the organization, its properties, users and subscription.",
        "permissions": ALL,
    },
    "general_manager": {
        "name": "Hotel General Manager",
        "scope": "property",
        "description": "Runs a property: all operations, finance approvals and AI agent configuration.",
        "permissions": [p for p in ALL if p not in ("subscription:manage", "organization:manage")],
    },
    "front_desk_manager": {
        "name": "Front Desk Manager",
        "scope": "property",
        "description": "Manages front office, reservations and guest services.",
        "permissions": [
            "dashboard:view", "properties:view", "users:view", "rooms:view", "guests:view", "guests:manage",
            "reservations:view", "reservations:manage", "frontdesk:operate", "housekeeping:view",
            "maintenance:view", "maintenance:manage", "finance:view", "finance:manage", "reports:view",
            "agents:view", "agents:use", "approvals:decide", "audit:view",
        ],
    },
    "front_desk_employee": {
        "name": "Front Desk Employee",
        "scope": "property",
        "description": "Checks guests in and out and handles reservations.",
        "permissions": [
            "dashboard:view", "properties:view", "rooms:view", "guests:view", "guests:manage",
            "reservations:view", "reservations:manage", "frontdesk:operate", "housekeeping:view",
            "maintenance:view", "maintenance:manage", "finance:view", "agents:view", "agents:use",
        ],
    },
    "housekeeping_manager": {
        "name": "Housekeeping Manager",
        "scope": "property",
        "description": "Plans and supervises housekeeping.",
        "permissions": [
            "dashboard:view", "properties:view", "rooms:view", "housekeeping:view", "housekeeping:manage",
            "maintenance:view", "maintenance:manage", "reservations:view", "reports:view", "agents:view",
            "agents:use",
        ],
    },
    "housekeeping_employee": {
        "name": "Housekeeping Employee",
        "scope": "property",
        "description": "Updates the status of assigned rooms and tasks.",
        "permissions": ["properties:view", "rooms:view", "housekeeping:view", "housekeeping:manage",
                        "maintenance:view", "maintenance:manage"],
    },
    "finance_manager": {
        "name": "Finance Manager",
        "scope": "property",
        "description": "Owns billing, payments, approvals and the night audit.",
        "permissions": [
            "dashboard:view", "properties:view", "guests:view", "reservations:view", "finance:view",
            "finance:manage", "finance:approve", "revenue:view", "reports:view", "agents:view", "agents:use",
            "approvals:decide", "audit:view",
        ],
    },
    "finance_employee": {
        "name": "Finance Employee",
        "scope": "property",
        "description": "Posts charges and payments.",
        "permissions": ["dashboard:view", "properties:view", "guests:view", "reservations:view", "finance:view",
                        "finance:manage", "reports:view", "agents:view"],
    },
    "maintenance_employee": {
        "name": "Maintenance Employee",
        "scope": "property",
        "description": "Works maintenance tickets.",
        "permissions": ["properties:view", "rooms:view", "maintenance:view", "maintenance:manage"],
    },
    "revenue_manager": {
        "name": "Revenue Manager",
        "scope": "property",
        "description": "Manages pricing, demand and distribution.",
        "permissions": [
            "dashboard:view", "properties:view", "rooms:view", "rooms:manage", "reservations:view",
            "revenue:view", "revenue:manage", "finance:view", "reports:view", "agents:view", "agents:use",
            "approvals:decide",
        ],
    },
    "read_only_analyst": {
        "name": "Read-Only Analyst",
        "scope": "organization",
        "description": "Read-only access to operational and financial data and reports.",
        "permissions": [p for p in VIEW_ALL if p != "users:view"],
    },
}


def sync_rbac(conn: Connection) -> None:
    """Idempotently upsert system roles and permissions. Requires the owner role."""
    for key, desc in PERMISSIONS.items():
        conn.execute(
            text(
                "INSERT INTO permissions (id, key, description) VALUES (gen_random_uuid(), :k, :d) "
                "ON CONFLICT (key) DO UPDATE SET description = EXCLUDED.description"
            ),
            {"k": key, "d": desc},
        )
    for key, role in ROLES.items():
        existing = conn.execute(
            text("SELECT id FROM roles WHERE organization_id IS NULL AND key = :k"), {"k": key}
        ).scalar()
        if existing is None:
            existing = conn.execute(
                text(
                    "INSERT INTO roles (id, organization_id, key, name, description, scope, is_system) "
                    "VALUES (gen_random_uuid(), NULL, :k, :n, :d, :s, true) RETURNING id"
                ),
                {"k": key, "n": role["name"], "d": role["description"], "s": role["scope"]},
            ).scalar()
        else:
            conn.execute(
                text("UPDATE roles SET name = :n, description = :d, scope = :s WHERE id = :id"),
                {"n": role["name"], "d": role["description"], "s": role["scope"], "id": existing},
            )
        conn.execute(text("DELETE FROM role_permissions WHERE role_id = :r"), {"r": existing})
        conn.execute(
            text(
                "INSERT INTO role_permissions (role_id, permission_id) "
                "SELECT :r, id FROM permissions WHERE key = ANY(:keys)"
            ),
            {"r": existing, "keys": role["permissions"]},
        )
