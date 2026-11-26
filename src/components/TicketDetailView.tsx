import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  AlertCircle,
  Send,
  Wrench,
  RotateCcw,
  UserCheck,
  Upload,
  FileImage,
} from 'lucide-react';
import { apiFetch, UploadedFileMeta, uploadEvidenceFiles } from '../api';
import {
  ReopenRequestItem,
  TechnicianSummary,
  Ticket,
  TicketAssignmentItem,
  TicketEvidenceItem,
  TicketHistoryItem,
  User,
} from '../types';
import { formatShortDate, PriorityLabel, StatusLabel } from './StatusText';

interface TicketDetailViewProps {
  ticketId: number;
  user: User;
  onBack: () => void;
  onUpdated?: () => void;
}

const LIFECYCLE_STEPS = ['OPEN', 'ASSIGNED', 'IN PROGRESS', 'RESOLVED'] as const;

export const TicketDetailView: React.FC<TicketDetailViewProps> = ({
  ticketId,
  user,
  onBack,
  onUpdated,
}) => {
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [history, setHistory] = useState<TicketHistoryItem[]>([]);
  const [evidence, setEvidence] = useState<TicketEvidenceItem[]>([]);
  const [assignments, setAssignments] = useState<TicketAssignmentItem[]>([]);
  const [reopenRequests, setReopenRequests] = useState<ReopenRequestItem[]>([]);
  const [technicians, setTechnicians] = useState<TechnicianSummary[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionFeedback, setActionFeedback] = useState('');

  // Comment state
  const [comment, setComment] = useState('');

  // Admin assignment state
  const [selectedTechId, setSelectedTechId] = useState('');
  const [assignReason, setAssignReason] = useState('');

  // Technician work / resolution state
  const [progressNote, setProgressNote] = useState('');
  const [resolutionNote, setResolutionNote] = useState('');
  const [timeSpent, setTimeSpent] = useState('30');
  const [resEvidence, setResEvidence] = useState<UploadedFileMeta[]>([]);

  // Reopen request state (Student/Teacher)
  const [reopenReason, setReopenReason] = useState('');
  const [reopenEvidence, setReopenEvidence] = useState<UploadedFileMeta[]>([]);

  // Reopen decision state (Admin/Technician)
  const [decisionReason, setDecisionReason] = useState('');

  const loadTicket = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiFetch<{
        ticket: Ticket;
        history: TicketHistoryItem[];
        evidence: TicketEvidenceItem[];
        assignments: TicketAssignmentItem[];
        reopenRequests: ReopenRequestItem[];
      }>(`/api/tickets/${ticketId}`);
      setTicket(data.ticket);
      setHistory(data.history);
      setEvidence(data.evidence);
      setAssignments(data.assignments);
      setReopenRequests(data.reopenRequests);
      if (data.ticket.assigned_technician_id) {
        setSelectedTechId(String(data.ticket.assigned_technician_id));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load ticket.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTicket();
    if (user.role === 'admin') {
      apiFetch<{ technicians: TechnicianSummary[] }>('/api/admin/technicians')
        .then((res) => setTechnicians(res.technicians || []))
        .catch(() => {});
    }
  }, [ticketId, user.role]);

  const refreshAll = async (msg: string) => {
    setActionFeedback(msg);
    await loadTicket();
    onUpdated?.();
  };

  const handleAssign = async (actionType: 'ASSIGN' | 'REASSIGN' | 'RETURN') => {
    setError('');
    setActionFeedback('');
    try {
      const res = await apiFetch<{ message: string }>(`/api/tickets/${ticketId}/assign`, {
        method: 'POST',
        body: JSON.stringify({
          technician_id: actionType === 'RETURN' ? null : Number(selectedTechId),
          action_type: actionType,
          reason: assignReason,
        }),
      });
      setAssignReason('');
      await refreshAll(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Assignment action failed.');
    }
  };

  const handleTechStatus = async (
    newStatus: string,
    opts?: { requestInfo?: boolean }
  ) => {
    setError('');
    setActionFeedback('');
    try {
      const res = await apiFetch<{ message: string }>(`/api/tickets/${ticketId}/status`, {
        method: 'POST',
        body: JSON.stringify({
          new_status: newStatus,
          note: progressNote,
          resolution_note: resolutionNote,
          time_spent_minutes: Number(timeSpent) || 0,
          request_info: Boolean(opts?.requestInfo),
          evidence_files: resEvidence,
        }),
      });
      setProgressNote('');
      setResolutionNote('');
      setResEvidence([]);
      await refreshAll(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Status update failed.');
    }
  };

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!comment.trim()) return;
    setError('');
    try {
      await apiFetch(`/api/tickets/${ticketId}/comment`, {
        method: 'POST',
        body: JSON.stringify({ message: comment }),
      });
      setComment('');
      await refreshAll('Comment added to activity history.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to post comment.');
    }
  };

  const handleReopenRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const res = await apiFetch<{ message: string }>(`/api/tickets/${ticketId}/reopen-request`, {
        method: 'POST',
        body: JSON.stringify({ reason: reopenReason, evidence_files: reopenEvidence }),
      });
      setReopenReason('');
      setReopenEvidence([]);
      await refreshAll(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reopen request failed.');
    }
  };

  const handleReopenDecision = async (requestId: number, decision: 'APPROVED' | 'REJECTED') => {
    setError('');
    try {
      const res = await apiFetch<{ message: string }>(`/api/tickets/${ticketId}/reopen-decision`, {
        method: 'POST',
        body: JSON.stringify({ request_id: requestId, decision, decision_reason: decisionReason }),
      });
      setDecisionReason('');
      await refreshAll(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reopen decision failed.');
    }
  };

  if (loading) {
    return (
      <div className="max-w-5xl mx-auto space-y-4">
        <div className="h-8 w-40 bg-[#DCE5EA]/60 rounded animate-pulse" />
        <div className="h-64 bg-white border border-[#DCE5EA] rounded-xl animate-pulse" />
      </div>
    );
  }

  if (!ticket) {
    return (
      <div className="max-w-3xl mx-auto bg-white border border-[#DCE5EA] rounded-xl p-8">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#17243A] mb-4"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back</span>
        </button>
        <div className="p-4 rounded-lg bg-[#FDF2F2] border border-[#F5C2C2] text-sm text-[#8C1D18]">
          {error || 'Ticket could not be loaded.'}
        </div>
      </div>
    );
  }

  const currentStepIdx = LIFECYCLE_STEPS.indexOf(ticket.status);
  const dynamicObj: Record<string, string> = (() => {
    try {
      return ticket.dynamic_details ? JSON.parse(ticket.dynamic_details) : {};
    } catch {
      return {};
    }
  })();
  const pendingReopen = reopenRequests.find((r) => r.status === 'PENDING');

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#52657D] hover:text-[#17243A]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Tickets</span>
        </button>

        <div className="flex items-center gap-3 text-xs text-[#7893AC]">
          <span className="font-mono-tabular font-semibold text-[#17243A]">{ticket.ticket_code}</span>
          <span>·</span>
          <span>Created {formatShortDate(ticket.created_at)}</span>
          <span>·</span>
          <span>Updated {formatShortDate(ticket.updated_at)}</span>
        </div>
      </div>

      {error && (
        <div role="alert" className="p-3.5 rounded-lg bg-[#FDF2F2] border border-[#F5C2C2] text-xs text-[#8C1D18] flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {actionFeedback && (
        <div className="p-3.5 rounded-lg bg-[#EFF6F3] border border-[#B8D4C7] text-xs text-[#263F37] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{actionFeedback}</span>
        </div>
      )}

      {/* LIFECYCLE PROGRESS HEADER */}
      <div className="bg-white border border-[#DCE5EA] rounded-xl p-6">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
          <div className="space-y-2 max-w-3xl">
            <div className="flex flex-wrap items-center gap-2.5 text-xs text-[#7893AC]">
              <span className="font-mono-tabular font-semibold text-[#17243A]">{ticket.ticket_code}</span>
              <span>·</span>
              <span className="font-medium text-[#17243A]">{ticket.category}</span>
              <span>·</span>
              <PriorityLabel priority={ticket.priority} />
              <span>·</span>
              <span>{ticket.department}</span>
            </div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-[#17243A]">
              {ticket.title}
            </h1>
          </div>
          <div className="shrink-0">
            <StatusLabel status={ticket.status} />
          </div>
        </div>

        {/* 4-Step Visual Timeline */}
        <div className="mt-6 pt-6 border-t border-[#DCE5EA] grid grid-cols-2 sm:grid-cols-4 gap-3">
          {LIFECYCLE_STEPS.map((step, idx) => {
            const done = idx <= currentStepIdx;
            const active = idx === currentStepIdx;
            return (
              <div key={step} className="flex items-center gap-2.5">
                <div
                  className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-mono-tabular font-bold shrink-0 ${
                    done
                      ? active && step !== 'RESOLVED'
                        ? 'bg-[#17243A] text-white'
                        : 'bg-[#263F37] text-white'
                      : 'bg-[#F7F8FA] border border-[#DCE5EA] text-[#7893AC]'
                  }`}
                >
                  {idx + 1}
                </div>
                <div className="min-w-0">
                  <div className={`text-xs font-semibold truncate ${done ? 'text-[#17243A]' : 'text-[#7893AC]'}`}>
                    {step}
                  </div>
                  <div className="text-[11px] text-[#7893AC]">
                    {active ? 'Current stage' : done ? 'Completed' : 'Pending'}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* LEFT 2 COLUMNS: DESCRIPTION, EVIDENCE, TIMELINE */}
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-white border border-[#DCE5EA] rounded-xl p-6 space-y-5">
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#7893AC]">
                Issue Description
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[#17243A] whitespace-pre-line">
                {ticket.description}
              </p>
            </div>

            {Object.keys(dynamicObj).length > 0 && (
              <div className="pt-4 border-t border-[#DCE5EA]">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#7893AC] mb-2.5">
                  {ticket.category} Diagnostics
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  {Object.entries(dynamicObj).map(([k, v]) => (
                    <div key={k}>
                      <div className="text-[#7893AC] capitalize">{k.replace(/([A-Z])/g, ' $1')}</div>
                      <div className="mt-0.5 font-semibold text-[#17243A]">{v || '—'}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {(ticket.impact_assessment || ticket.urgency_justification) && (
              <div className="pt-4 border-t border-[#DCE5EA] grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <div className="text-[#7893AC]">Impact Assessment</div>
                  <div className="mt-0.5 font-medium text-[#17243A]">{ticket.impact_assessment || '—'}</div>
                </div>
                <div>
                  <div className="text-[#7893AC]">Urgency Justification</div>
                  <div className="mt-0.5 font-medium text-[#17243A]">{ticket.urgency_justification || '—'}</div>
                </div>
              </div>
            )}

            {ticket.status === 'RESOLVED' && ticket.resolution_note && (
              <div className="pt-4 border-t border-[#DCE5EA]">
                <div className="p-4 rounded-lg bg-[#EFF6F3] border border-[#B8D4C7]">
                  <div className="flex items-center justify-between text-xs font-semibold text-[#263F37]">
                    <span>Verified Resolution Note</span>
                    {ticket.time_spent_minutes > 0 && (
                      <span className="font-mono-tabular">{ticket.time_spent_minutes} mins logged</span>
                    )}
                  </div>
                  <p className="mt-1.5 text-sm text-[#17243A]">{ticket.resolution_note}</p>
                </div>
              </div>
            )}

            {/* Evidence Gallery */}
            {evidence.length > 0 && (
              <div className="pt-4 border-t border-[#DCE5EA]">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#7893AC] mb-3">
                  Uploaded Evidence ({evidence.length})
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {evidence.map((ev) => (
                    <div key={ev.id} className="rounded-lg border border-[#DCE5EA] overflow-hidden bg-[#F7F8FA]">
                      {ev.mime_type.startsWith('video/') ? (
                        <video controls src={ev.file_path} className="w-full h-44 object-cover bg-black" />
                      ) : (
                        <img
                          src={ev.file_path}
                          alt={ev.file_name}
                          referrerPolicy="no-referrer"
                          className="w-full h-44 object-cover"
                        />
                      )}
                      <div className="px-3 py-2 flex items-center justify-between text-[11px] text-[#52657D] bg-white border-t border-[#DCE5EA]">
                        <span className="truncate font-medium text-[#17243A] flex items-center gap-1.5">
                          <FileImage className="w-3.5 h-3.5 text-[#7893AC]" />
                          {ev.file_name}
                        </span>
                        <span className="uppercase text-[#7893AC] shrink-0">{ev.stage}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* APPEND-ONLY ACTIVITY TIMELINE */}
          <div className="bg-white border border-[#DCE5EA] rounded-xl p-6">
            <h2 className="font-display text-base font-bold text-[#17243A] mb-4">
              Append-Only Activity Timeline
            </h2>

            <div className="space-y-4">
              {history.map((item) => (
                <div key={item.id} className="flex gap-3 pb-4 border-b border-[#DCE5EA] last:border-b-0 last:pb-0">
                  <div className="w-7 h-7 rounded-full bg-[#F7F8FA] border border-[#DCE5EA] flex items-center justify-center shrink-0 mt-0.5">
                    <Clock className="w-3.5 h-3.5 text-[#7893AC]" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-[#17243A]">{item.action}</span>
                      <span className="font-mono-tabular text-[11px] text-[#7893AC]">
                        {formatShortDate(item.created_at)}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-[#7893AC]">
                      By {item.actor_name} ({item.actor_role})
                      {item.old_status && item.new_status && item.old_status !== item.new_status && (
                        <span> · {item.old_status} → {item.new_status}</span>
                      )}
                    </div>
                    {item.note && (
                      <p className="mt-1.5 text-xs text-[#17243A] leading-relaxed">{item.note}</p>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <form onSubmit={handlePostComment} className="mt-5 pt-4 border-t border-[#DCE5EA] flex gap-2">
              <input
                type="text"
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Add a clarification, follow-up note, or reply..."
                className="flex-1 px-3.5 py-2 rounded-lg bg-[#F7F8FA] border border-[#DCE5EA] text-xs focus:bg-white focus:outline-none focus:border-[#17243A]"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#17243A] text-white text-xs font-semibold hover:bg-[#223554] whitespace-nowrap"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Post</span>
              </button>
            </form>
          </div>
        </div>

        {/* RIGHT COLUMN: METADATA & ROLE WORKFLOW CONTROLS */}
        <div className="space-y-6">
          <div className="bg-white border border-[#DCE5EA] rounded-xl p-5 space-y-3 text-xs">
            <h3 className="font-display text-sm font-bold text-[#17243A]">Ticket Metadata</h3>
            <div className="flex justify-between gap-2 py-1.5 border-b border-[#DCE5EA]">
              <span className="text-[#7893AC]">Location</span>
              <span className="font-semibold text-[#17243A] text-right">
                {ticket.building}, {ticket.floor}, {ticket.room_lab}
              </span>
            </div>
            <div className="flex justify-between gap-2 py-1.5 border-b border-[#DCE5EA]">
              <span className="text-[#7893AC]">Reporter</span>
              <span className="font-semibold text-[#17243A] text-right">
                {ticket.reporter_name} ({ticket.reporter_external_id})
              </span>
            </div>
            <div className="flex justify-between gap-2 py-1.5 border-b border-[#DCE5EA]">
              <span className="text-[#7893AC]">Assigned Technician</span>
              <span className="font-semibold text-[#17243A] text-right">
                {ticket.technician_name || 'Unassigned'}
              </span>
            </div>
            <div className="flex justify-between gap-2 py-1.5">
              <span className="text-[#7893AC]">Preferred Contact</span>
              <span className="font-medium text-[#17243A] text-right">{ticket.preferred_contact}</span>
            </div>
          </div>

          {/* ADMIN ASSIGNMENT CONTROLS */}
          {user.role === 'admin' && ticket.status !== 'RESOLVED' && (
            <div className="bg-white border border-[#DCE5EA] rounded-xl p-5 space-y-3">
              <h3 className="font-display text-sm font-bold text-[#17243A] flex items-center gap-1.5">
                <UserCheck className="w-4 h-4 text-[#7893AC]" />
                <span>Technician Assignment</span>
              </h3>

              <div>
                <label className="block text-[11px] font-semibold text-[#52657D] mb-1">
                  Select Verified Technician
                </label>
                <select
                  value={selectedTechId}
                  onChange={(e) => setSelectedTechId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#F7F8FA] border border-[#DCE5EA] text-xs"
                >
                  <option value="">-- Choose Technician --</option>
                  {technicians.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.full_name} ({t.assigned_count + t.in_progress_count} active · {t.department})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#52657D] mb-1">
                  Assignment / Reason Note
                </label>
                <textarea
                  rows={2}
                  value={assignReason}
                  onChange={(e) => setAssignReason(e.target.value)}
                  placeholder="Required for reassigning or returning to Open..."
                  className="w-full px-3 py-2 rounded-lg bg-[#F7F8FA] border border-[#DCE5EA] text-xs"
                />
              </div>

              <div className="flex flex-col gap-2">
                {!ticket.assigned_technician_id ? (
                  <button
                    type="button"
                    onClick={() => handleAssign('ASSIGN')}
                    className="w-full py-2 px-3 rounded-lg bg-[#17243A] text-white text-xs font-semibold hover:bg-[#223554]"
                  >
                    Assign Technician
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => handleAssign('REASSIGN')}
                      className="w-full py-2 px-3 rounded-lg bg-[#17243A] text-white text-xs font-semibold hover:bg-[#223554]"
                    >
                      Reassign Technician (Reason Required)
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAssign('RETURN')}
                      className="w-full py-2 px-3 rounded-lg bg-white border border-[#DCE5EA] text-[#17243A] text-xs font-semibold hover:border-[#9E2A2B] hover:text-[#9E2A2B]"
                    >
                      Return to Open Queue
                    </button>
                  </>
                )}
              </div>

              {assignments.length > 0 && (
                <div className="pt-3 border-t border-[#DCE5EA] text-[11px] text-[#7893AC]">
                  Last action: {assignments[assignments.length - 1].action_type} by{' '}
                  {assignments[assignments.length - 1].assigned_by_name}
                </div>
              )}
            </div>
          )}

          {/* TECHNICIAN WORKFLOW CONTROLS */}
          {(user.role === 'technician' || user.role === 'admin') && ticket.status !== 'RESOLVED' && (
            <div className="bg-white border border-[#DCE5EA] rounded-xl p-5 space-y-4">
              <h3 className="font-display text-sm font-bold text-[#17243A] flex items-center gap-1.5">
                <Wrench className="w-4 h-4 text-[#7893AC]" />
                <span>Technician Execution</span>
              </h3>

              {ticket.status === 'ASSIGNED' && (
                <div className="space-y-2.5">
                  <textarea
                    rows={2}
                    value={progressNote}
                    onChange={(e) => setProgressNote(e.target.value)}
                    placeholder="Initial diagnostic note (optional)..."
                    className="w-full px-3 py-2 rounded-lg bg-[#F7F8FA] border border-[#DCE5EA] text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => handleTechStatus('IN PROGRESS')}
                    className="w-full py-2.5 px-3 rounded-lg bg-[#17243A] text-white text-xs font-semibold hover:bg-[#223554]"
                  >
                    Start Working on Ticket
                  </button>
                </div>
              )}

              {ticket.status === 'IN PROGRESS' && (
                <div className="space-y-4">
                  <div className="space-y-2 pb-3 border-b border-[#DCE5EA]">
                    <label className="block text-[11px] font-semibold text-[#52657D]">
                      Progress Update or Request Info
                    </label>
                    <textarea
                      rows={2}
                      value={progressNote}
                      onChange={(e) => setProgressNote(e.target.value)}
                      placeholder="Update reporter or ask for missing info..."
                      className="w-full px-3 py-2 rounded-lg bg-[#F7F8FA] border border-[#DCE5EA] text-xs"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => handleTechStatus('IN PROGRESS')}
                        className="py-1.5 px-2.5 rounded-lg bg-white border border-[#DCE5EA] text-xs font-semibold text-[#17243A]"
                      >
                        Post Update
                      </button>
                      <button
                        type="button"
                        onClick={() => handleTechStatus('IN PROGRESS', { requestInfo: true })}
                        className="py-1.5 px-2.5 rounded-lg bg-white border border-[#DCE5EA] text-xs font-semibold text-[#B45309]"
                      >
                        Request Info
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    <label className="block text-[11px] font-semibold text-[#263F37]">
                      Mandatory Resolution Note <span className="text-[#9E2A2B]">*</span>
                    </label>
                    <textarea
                      rows={3}
                      value={resolutionNote}
                      onChange={(e) => setResolutionNote(e.target.value)}
                      placeholder="Document root cause and exact fix applied..."
                      className="w-full px-3 py-2 rounded-lg bg-[#F7F8FA] border border-[#DCE5EA] text-xs"
                    />
                    <div>
                      <label className="block text-[11px] text-[#52657D] mb-1">
                        Time Spent (minutes)
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={timeSpent}
                        onChange={(e) => setTimeSpent(e.target.value)}
                        className="w-full px-3 py-1.5 rounded-lg bg-[#F7F8FA] border border-[#DCE5EA] text-xs font-mono-tabular"
                      />
                    </div>
                    <label className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-dashed border-[#7893AC] text-[11px] text-[#52657D] cursor-pointer hover:bg-[#F7F8FA]">
                      <Upload className="w-3.5 h-3.5" />
                      <span>
                        {resEvidence.length > 0
                          ? `${resEvidence.length} after-fix file(s) attached`
                          : 'Attach after-fix photo/video (optional)'}
                      </span>
                      <input
                        type="file"
                        multiple
                        accept="image/*,video/mp4,video/webm"
                        className="hidden"
                        onChange={async (e) => {
                          if (!e.target.files?.length) return;
                          const uploaded = await uploadEvidenceFiles(Array.from(e.target.files));
                          setResEvidence((prev) => [...prev, ...uploaded]);
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => handleTechStatus('RESOLVED')}
                      className="w-full py-2.5 px-3 rounded-lg bg-[#263F37] text-white text-xs font-semibold hover:bg-[#1D312B]"
                    >
                      Mark Ticket Resolved
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* REOPENING REQUEST (STUDENT / TEACHER ON RESOLVED TICKET) */}
          {(user.role === 'student' || user.role === 'teacher') &&
            ticket.status === 'RESOLVED' &&
            !pendingReopen && (
              <form onSubmit={handleReopenRequest} className="bg-white border border-[#DCE5EA] rounded-xl p-5 space-y-3">
                <h3 className="font-display text-sm font-bold text-[#17243A] flex items-center gap-1.5">
                  <RotateCcw className="w-4 h-4 text-[#7893AC]" />
                  <span>Issue Still Persists?</span>
                </h3>
                <p className="text-[11px] text-[#52657D]">
                  Request ticket reopening with a clear reason so Admin or the Technician can review.
                </p>
                <textarea
                  required
                  rows={3}
                  value={reopenReason}
                  onChange={(e) => setReopenReason(e.target.value)}
                  placeholder="Explain why the issue returned or remains unresolved..."
                  className="w-full px-3 py-2 rounded-lg bg-[#F7F8FA] border border-[#DCE5EA] text-xs"
                />
                <label className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-dashed border-[#7893AC] text-[11px] text-[#52657D] cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>
                    {reopenEvidence.length > 0 ? 'Supporting evidence attached' : 'Attach supporting evidence (optional)'}
                  </span>
                  <input
                    type="file"
                    accept="image/*,video/mp4,video/webm"
                    className="hidden"
                    onChange={async (e) => {
                      if (!e.target.files?.length) return;
                      const uploaded = await uploadEvidenceFiles(Array.from(e.target.files));
                      setReopenEvidence(uploaded);
                    }}
                  />
                </label>
                <button
                  type="submit"
                  className="w-full py-2 px-3 rounded-lg bg-[#17243A] text-white text-xs font-semibold"
                >
                  Request Ticket Reopening
                </button>
              </form>
            )}

          {/* PENDING REOPENING REVIEW (ADMIN / ASSIGNED TECHNICIAN) */}
          {pendingReopen && (
            <div className="bg-[#FFFBEB] border border-[#F59E0B] rounded-xl p-5 space-y-3">
              <div className="text-xs font-bold text-[#17243A]">Pending Reopening Request</div>
              <p className="text-xs text-[#52657D]">
                <span className="font-semibold text-[#17243A]">{pendingReopen.requested_by_name}:</span>{' '}
                {pendingReopen.reason}
              </p>

              {(user.role === 'admin' || user.role === 'technician') && (
                <div className="space-y-2.5 pt-2 border-t border-[#F59E0B]/40">
                  <textarea
                    rows={2}
                    value={decisionReason}
                    onChange={(e) => setDecisionReason(e.target.value)}
                    placeholder="Decision reason (required)..."
                    className="w-full px-3 py-2 rounded-lg bg-white border border-[#DCE5EA] text-xs"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => handleReopenDecision(pendingReopen.id, 'APPROVED')}
                      className="py-2 px-3 rounded-lg bg-[#263F37] text-white text-xs font-semibold"
                    >
                      Approve Reopen
                    </button>
                    <button
                      type="button"
                      onClick={() => handleReopenDecision(pendingReopen.id, 'REJECTED')}
                      className="py-2 px-3 rounded-lg bg-white border border-[#9E2A2B] text-[#9E2A2B] text-xs font-semibold"
                    >
                      Reject
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
