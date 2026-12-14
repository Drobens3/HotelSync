---
name: human-approval-workflows
description: "Design HotelSync human-in-the-loop approvals: approvals bound to exact actions, expiry, revalidation, atomic consume, duplicate prevention and audit logging, for both code proposals and hotel agent actions."
---

# Skill: Human Approval Workflows

**Skill name:** `human-approval-workflows`
**Used by:** Vera (`security-engineer`), Nova (`agent-console-engineer`), Quinn (`qa-engineer`)

## Purpose

Ensure that high-impact AI actions happen only after an authorized human approves exactly that action.

## When to use it

- Building the code-change approval flow.
- Building hotel agent approvals (refunds, adjustments, discounts, exports, overrides).

## Required practices

1. Approval record stores: action type, canonical payload, `payload_sha256`, base revision (e.g. Git head SHA), requester, approver, status, `expires_at`.
2. Approving re-checks: approver authorization, status = pending, not expired, hash matches stored payload, base revision unchanged.
3. Consume atomically: `update ... set status='approved' where id=$1 and status='pending' returning *` — zero rows means duplicate/stale.
4. Any change to the payload requires a new approval (OWASP AI Agent Security: 'Bind approval to the exact action').
5. Rejection is final and never triggers execution.
6. Write an audit log entry for request, approval/rejection and execution result.

## Implementation guidelines

- Hotel agent actions requiring approval: refunds, financial adjustments, large discounts, destructive operations, sensitive exports, major pricing changes, permission changes, policy overrides.
- Default proposal expiry: 24 hours.
- Show the human exactly what will happen (diff for code; amounts/targets for hotel actions).

## Security considerations

- A chat message saying 'approved' is never an approval; only the authenticated approve endpoint is.
- Agents cannot approve their own requests or edit approval rules.

## Validation checklist

- [ ] Hash binding tested.
- [ ] Expiry tested.
- [ ] Duplicate approve → no second execution.
- [ ] Reject → no execution.
- [ ] Audit entries present.

## Relevant examples

- `knowledge/agent-console-engineer/examples/01-mocked-atomic-commit/` covers stale + duplicate approval (executed).
- Hotel example: refund of $120 → approval with hash of {folio_id, amount, reason}.
