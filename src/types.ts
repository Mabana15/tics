export type UserRole = 'student' | 'teacher' | 'technician' | 'admin';
export type TicketCategory = 'Hardware' | 'Software' | 'Network' | 'Facility';
export type TicketPriority = 'Low' | 'Medium' | 'High' | 'Critical';
export type TicketStatus = 'OPEN' | 'ASSIGNED' | 'IN PROGRESS' | 'RESOLVED';

export interface User {
  id: number;
  external_id: string;
  role: UserRole;
  full_name: string;
  email: string;
  department: string;
  phone?: string;
  is_demo?: number;
}

export interface Ticket {
  id: number;
  ticket_code: string;
  reporter_id: number;
  reporter_name?: string;
  reporter_external_id?: string;
  reporter_role?: UserRole;
  reporter_email?: string;
  title: string;
  description: string;
  category: TicketCategory;
  priority: TicketPriority;
  status: TicketStatus;
  building: string;
  floor: string;
  room_lab: string;
  department: string;
  impact_assessment: string;
  urgency_justification: string;
  preferred_contact: string;
  is_confidential: number;
  is_draft: number;
  dynamic_details: string;
  assigned_technician_id: number | null;
  technician_name?: string | null;
  technician_external_id?: string | null;
  technician_email?: string | null;
  resolution_note: string;
  time_spent_minutes: number;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface TicketHistoryItem {
  id: number;
  ticket_id: number;
  actor_id: number;
  actor_name: string;
  actor_role: string;
  action: string;
  note: string;
  old_status: string | null;
  new_status: string | null;
  created_at: string;
}

export interface TicketEvidenceItem {
  id: number;
  ticket_id: number;
  uploaded_by: number;
  stage: 'report' | 'resolution' | 'reopen';
  file_name: string;
  mime_type: string;
  file_size: number;
  file_path: string;
  created_at: string;
}

export interface TicketAssignmentItem {
  id: number;
  ticket_id: number;
  technician_id: number | null;
  technician_name?: string | null;
  assigned_by: number;
  assigned_by_name?: string;
  action_type: 'ASSIGN' | 'REASSIGN' | 'RETURN';
  reason: string;
  created_at: string;
}

export interface ReopenRequestItem {
  id: number;
  ticket_id: number;
  ticket_code?: string;
  title?: string;
  requested_by: number;
  requested_by_name?: string;
  reason: string;
  evidence_id: number | null;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  reviewed_by: number | null;
  reviewed_by_name?: string | null;
  decision_reason: string;
  created_at: string;
  reviewed_at: string | null;
}

export interface NotificationItem {
  id: number;
  user_id: number;
  ticket_id: number | null;
  title: string;
  message: string;
  type: string;
  is_read: number;
  created_at: string;
}

export interface TechnicianSummary {
  id: number;
  external_id: string;
  full_name: string;
  email: string;
  department: string;
  phone: string;
  is_active: number;
  assigned_count: number;
  in_progress_count: number;
  resolved_count: number;
  avg_minutes: number | null;
}

export interface AnalyticsData {
  summary: {
    total: number;
    open_count: number;
    assigned_count: number;
    in_progress_count: number;
    resolved_count: number;
    avg_resolution_hours: number | null;
  };
  byCategory: Array<{ label: string; count: number }>;
  byBuilding: Array<{ label: string; count: number }>;
  byDepartment: Array<{ label: string; count: number }>;
  recurringHotspots: Array<{
    building: string;
    room_lab: string;
    category: string;
    ticket_count: number;
    active_count: number;
  }>;
  pendingReopens: ReopenRequestItem[];
  recoveryRequests: Array<{
    id: number;
    external_id: string;
    email: string;
    role: string;
    reason: string;
    status: string;
    created_at: string;
  }>;
}

export interface DraftAnalysisResult {
  mode: 'gemini' | 'rule-based-fallback';
  modelName: string;
  improvedTitle: string;
  improvedDescription: string;
  suggestedCategory: TicketCategory;
  suggestedPriority: TicketPriority;
  missingInformation: string[];
  reasoning: string;
}

export interface DashboardPreferences {
  sidebarCollapsed: boolean;
  widgetOrder: string[];
  hiddenWidgets: string[];
}
