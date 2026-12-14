# Check-in flow (front desk) — proposed

Goal: check in an arriving guest in ≤ 3 screens / ≤ 6 taps when everything is ready, with explicit, recoverable handling when it is not.

```mermaid
flowchart TD
  A["Front Desk → Today's arrivals<br/>(sorted: ready rooms first)"] --> B{"Reservation confirmed<br/>and arrival = today?"}
  B -- no --> B1["Show reason + allowed actions<br/>(early arrival needs approval)"]
  B -- yes --> C{"Room assigned?"}
  C -- no --> C1["Suggest available clean rooms<br/>of booked type (1 tap to assign)"] --> D
  C -- yes --> D{"Room vacant + clean/inspected<br/>+ operational?"}
  D -- no --> D1["Explain state (dirty / out of service)<br/>offer: move room · notify housekeeping"]
  D -- yes --> E["Review: guest, dates, room, balance due<br/>ID verified ☐ (required)"]
  E --> F["Primary button: Check in<br/>(confirmation names guest + room)"]
  F --> G["Server workflow: status → checked_in,<br/>room → occupied, history + audit"]
  G --> H["Success: key/room info, next arrival"]
  G -- "server error" --> X["Clear error, nothing changed;<br/>no optimistic success"]
```

HIG principles applied: order by importance (ready rooms first), one primary action per view, destructive/irreversible step confirmed by name, targets ≥ 44 px, status conveyed with text + icon (not color alone), works one-handed on the mobile tab bar layout.
