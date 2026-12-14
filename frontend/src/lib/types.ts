export interface PropertySummary {
  id: string;
  name: string;
  code: string;
  timezone: string;
  currency: string;
  city: string | null;
  country: string | null;
}

export interface Me {
  id: string;
  email: string;
  full_name: string;
  job_title: string | null;
  email_verified: boolean;
  mfa_enabled: boolean;
  organization: { id: string; name: string; slug: string; is_demo: boolean; country: string | null };
  roles: { key: string; name: string; property_id: string | null }[];
  org_permissions: string[];
  properties: PropertySummary[];
}

export interface Property extends PropertySummary {
  property_type: string;
  email: string | null;
  phone: string | null;
  address_line1: string | null;
  address_line2: string | null;
  region: string | null;
  postal_code: string | null;
  star_rating: number | null;
  check_in_time: string;
  check_out_time: string;
  is_active: boolean;
  created_at: string;
  room_count: number;
  business_date: string | null;
}

export interface Kpis {
  business_date: string;
  currency: string;
  revenue_today_minor: number;
  revenue_month_minor: number;
  occupancy_rate: number;
  rooms_total: number;
  rooms_sold_tonight: number;
  available_rooms: number;
  occupied_rooms: number;
  arrivals_today: number;
  departures_today: number;
  pending_reservations: number;
  rooms_awaiting_cleaning: number;
  outstanding_balance_minor: number;
  active_maintenance_tickets: number;
  active_ai_agents: number;
  pending_ai_approvals: number;
  ai_tasks_completed_today: number;
}

export interface DailyPoint {
  date: string;
  revenue_minor: number;
  room_revenue_minor: number;
  rooms_sold: number;
  occupancy_rate: number;
  adr_minor: number;
  revpar_minor: number;
}

export interface Charts {
  currency: string;
  daily: DailyPoint[];
  reservations_by_source: { source: string; count: number }[];
  revenue_by_room_type: { room_type: string; revenue_minor: number }[];
  housekeeping: { date: string; completed: number; total: number; avg_minutes: number | null }[];
  agent_performance: { agent_key: string; name: string; completed: number; failed: number }[];
}

export interface ReservationRow {
  id: string;
  confirmation_number: string;
  guest_name: string;
  status: string;
  source: string;
  check_in_date: string;
  check_out_date: string;
  nights: number;
  rooms: string | null;
  total_amount_minor: number;
  currency: string;
  created_at: string;
}

export interface Lists {
  business_date: string;
  arrivals: ReservationRow[];
  departures: ReservationRow[];
  recent_reservations: ReservationRow[];
  recent_ai_activity: { agent_key: string; event: string; message: string; level: string; is_simulated: boolean; created_at: string }[];
  pending_approvals: { id: string; agent_key: string; summary: string; risk_level: string; created_at: string }[];
  alerts: { severity: "critical" | "warning" | "info"; category: string; title: string; detail: string; link: string }[];
  tasks: { type: string; title: string; priority: string; status: string; due_at: string | null }[];
}

export type AgentStatus = "active" | "idle" | "working" | "awaiting_approval" | "paused" | "error" | "disabled";
export type AutomationMode = "manual" | "assisted" | "autonomous";

export interface Agent {
  key: string;
  id: string;
  name: string;
  persona: string;
  department: string;
  icon: string;
  description: string;
  responsibilities: string[];
  implementation_status: "planned" | "preview" | "available";
  planned_phase: number;
  is_enabled: boolean;
  status: AgentStatus;
  automation_mode: AutomationMode;
  last_activity_at: string | null;
  stats: { completed_today: number; pending: number; failed_today: number; pending_approvals: number };
}

export interface AgentTool {
  key: string;
  description: string;
  risk: "low" | "medium" | "high";
  is_allowed: boolean;
  requires_approval: boolean;
  approval_locked: boolean;
}

export interface AgentTask {
  id: string;
  title: string;
  status: string;
  error: string | null;
  is_simulated: boolean;
  created_at: string;
  completed_at: string | null;
}

export interface AgentDetail extends Agent {
  can_manage: boolean;
  system_prompt: string;
  configuration: {
    max_tasks_per_day: number;
    max_tokens_per_day: number;
    max_cost_per_day_minor: number;
    execution_timeout_seconds: number;
    max_retries: number;
    custom_instructions: string | null;
  };
  tools: AgentTool[];
  current_tasks: AgentTask[];
  completed_tasks: AgentTask[];
  approvals: { id: string; tool_key: string; summary: string; status: string; risk_level: string; created_at: string }[];
  activity: { id: string; level: string; event: string; message: string; is_simulated: boolean; created_at: string }[];
  metrics: {
    total_tasks: number;
    completed_tasks: number;
    failed_tasks: number;
    success_rate: number | null;
    input_tokens: number;
    output_tokens: number;
    cost_minor: number;
  };
}

export interface Plan {
  key: string;
  name: string;
  description: string | null;
  monthly_price_minor: number | null;
  annual_price_minor: number | null;
  currency: string;
  trial_days: number;
  max_properties: number | null;
  max_rooms: number | null;
  max_employees: number | null;
  monthly_ai_credits: number | null;
  allowed_agents: string[] | null;
  features: Record<string, unknown>;
}

export interface RoomRow {
  id: string;
  number: string;
  floor: number;
  room_type: string;
  room_type_code: string;
  max_occupancy: number;
  base_rate_minor: number;
  occupancy_status: "vacant" | "occupied";
  housekeeping_status: string;
  maintenance_status: string;
  current_guest: string | null;
  reserved_today: boolean;
}
