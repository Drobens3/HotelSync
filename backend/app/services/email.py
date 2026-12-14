"""Outbound email. Every message is written to email_outbox first.

The `console` backend (default in development) logs the message and marks it
sent; read links from the log or the email_outbox table. A real provider
(SMTP / transactional email API) is a Phase 6 integration.
"""

import logging
from datetime import UTC, datetime

from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models import EmailOutbox

log = logging.getLogger("hotelsync.email")


def send_email(db: Session, *, to: str, subject: str, body: str, template: str) -> EmailOutbox:
    msg = EmailOutbox(to_address=to, subject=subject, body_text=body, template=template)
    db.add(msg)
    backend = get_settings().email_backend
    if backend == "console":
        log.info("EMAIL to=%s subject=%s\n%s", to, subject, body)
        msg.status = "sent"
        msg.sent_at = datetime.now(UTC)
    else:
        # SMTP delivery is not implemented yet; leave queued for a worker.
        msg.status = "queued"
    return msg
