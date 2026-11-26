import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileText,
  Sparkles,
  Upload,
  X,
  ArrowRight,
  Eye,
} from 'lucide-react';
import { apiFetch, UploadedFileMeta, uploadEvidenceFiles } from '../api';
import {
  DraftAnalysisResult,
  Ticket,
  TicketCategory,
  TicketPriority,
  User,
} from '../types';
import { PriorityLabel, StatusLabel } from './StatusText';

interface ReportIssueFormProps {
  user: User;
  draftTicket?: Ticket | null;
  onSuccessTrackTicket: (ticketId: number) => void;
  onCancel?: () => void;
}

interface DuplicateMatch {
  id: number;
  ticket_code: string;
  title: string;
  category: string;
  priority: string;
  status: string;
  building: string;
  room_lab: string;
}

const BUILDINGS = ['Innovation Block', 'Science Wing', 'Central Library', 'Engineering Annex'];
const FLOORS = ['Ground Floor', '1st Floor', '2nd Floor', '3rd Floor', '4th Floor'];
const DEPARTMENTS = [
  'Computer Science',
  'Electronics Engineering',
  'Mechanical Engineering',
  'Data Science',
  'Physics & Photonics',
  'Information Technology',
  'Campus Operations',
];

export const ReportIssueForm: React.FC<ReportIssueFormProps> = ({
  user,
  draftTicket,
  onSuccessTrackTicket,
  onCancel,
}) => {
  const [title, setTitle] = useState(draftTicket?.title || '');
  const [description, setDescription] = useState(draftTicket?.description || '');
  const [category, setCategory] = useState<TicketCategory>(draftTicket?.category || 'Hardware');
  const [priority, setPriority] = useState<TicketPriority>(draftTicket?.priority || 'Medium');
  const [building, setBuilding] = useState(draftTicket?.building || 'Innovation Block');
  const [floor, setFloor] = useState(draftTicket?.floor || '2nd Floor');
  const [roomLab, setRoomLab] = useState(draftTicket?.room_lab || '');
  const [department, setDepartment] = useState(draftTicket?.department || user.department || 'Computer Science');

  // Dynamic category details
  const initialDynamic = (() => {
    try {
      return draftTicket?.dynamic_details ? JSON.parse(draftTicket.dynamic_details) : {};
    } catch {
      return {};
    }
  })();
  const [dynamicDetails, setDynamicDetails] = useState<Record<string, string>>(initialDynamic);

  // Expandable details
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [impactAssessment, setImpactAssessment] = useState(draftTicket?.impact_assessment || '');
  const [urgencyJustification, setUrgencyJustification] = useState(draftTicket?.urgency_justification || '');
  const [preferredContact, setPreferredContact] = useState(draftTicket?.preferred_contact || 'In-App Notification');
  const [isConfidential, setIsConfidential] = useState(Boolean(draftTicket?.is_confidential));
  const [evidenceFiles, setEvidenceFiles] = useState<UploadedFileMeta[]>([]);
  const [uploading, setUploading] = useState(false);

  // AI assistance
  const [aiLoading, setAiLoading] = useState(false);
  const [aiSuggestion, setAiSuggestion] = useState<DraftAnalysisResult | null>(null);

  // Duplicate check
  const [duplicates, setDuplicates] = useState<DuplicateMatch[]>([]);
  const [duplicateAcknowledged, setDuplicateAcknowledged] = useState(false);

  // Submission state
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [submittedTicket, setSubmittedTicket] = useState<Ticket | null>(null);
  const [draftSavedMsg, setDraftSavedMsg] = useState('');

  // Live duplicate check when building/room/category/title changes
  useEffect(() => {
    setDuplicateAcknowledged(false);
    const timer = setTimeout(() => {
      if (!roomLab.trim() && title.trim().length < 6) {
        setDuplicates([]);
        return;
      }
      apiFetch<{ matches: DuplicateMatch[] }>('/api/tickets/check-duplicates', {
        method: 'POST',
        body: JSON.stringify({ title, description, category, building, room_lab: roomLab }),
      })
        .then((res) => setDuplicates(res.matches || []))
        .catch(() => {});
    }, 350);
    return () => clearTimeout(timer);
  }, [title, description, category, building, roomLab]);

  const setDyn = (key: string, val: string) => {
    setDynamicDetails((prev) => ({ ...prev, [key]: val }));
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    setUploading(true);
    setError('');
    try {
      const uploaded = await uploadEvidenceFiles(Array.from(fileList));
      setEvidenceFiles((prev) => [...prev, ...uploaded]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'File upload failed.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleAnalyzeWithAi = async () => {
    setAiLoading(true);
    setError('');
    try {
      const res = await apiFetch<DraftAnalysisResult>('/api/ai/analyze-draft', {
        method: 'POST',
        body: JSON.stringify({
          title,
          description,
          category,
          building,
          floor,
          room_lab: roomLab,
          dynamic_details: dynamicDetails,
        }),
      });
      setAiSuggestion(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI draft analysis failed.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleSubmit = async (asDraft: boolean) => {
    setError('');
    setDraftSavedMsg('');

    if (!asDraft) {
      if (!title.trim() || !description.trim() || !building.trim() || !floor.trim() || !roomLab.trim()) {
        setError('Please complete all required fields: title, description, building, floor, and room/lab.');
        return;
      }
      if (duplicates.length > 0 && !duplicateAcknowledged) {
        setError('Please review the similar existing ticket warning below and click "Continue Anyway" if you still wish to file a new report.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const payload = {
        title,
        description,
        category,
        priority,
        building,
        floor,
        room_lab: roomLab,
        department,
        impact_assessment: impactAssessment,
        urgency_justification: urgencyJustification,
        preferred_contact: preferredContact,
        is_confidential: isConfidential,
        is_draft: asDraft,
        publish: !asDraft,
        dynamic_details: dynamicDetails,
        evidence_files: evidenceFiles,
      };

      const res = draftTicket?.is_draft
        ? await apiFetch<{ ticket: Ticket }>(`/api/tickets/${draftTicket.id}/draft`, {
            method: 'PUT',
            body: JSON.stringify(payload),
          })
        : await apiFetch<{ ticket: Ticket }>('/api/tickets', {
            method: 'POST',
            body: JSON.stringify(payload),
          });

      if (asDraft) {
        setDraftSavedMsg(`Draft saved (${res.ticket.ticket_code}). You can resume it from your dashboard.`);
      } else {
        setSubmittedTicket(res.ticket);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save ticket.');
    } finally {
      setSubmitting(false);
    }
  };

  if (submittedTicket) {
    return (
      <div className="max-w-2xl mx-auto bg-white border border-[#DCE5EA] rounded-xl p-8">
        <div className="flex items-start gap-4">
          <div className="w-11 h-11 rounded-lg bg-[#EFF6F3] border border-[#B8D4C7] flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-6 h-6 text-[#263F37]" />
          </div>
          <div>
            <div className="text-xs font-semibold text-[#263F37] uppercase tracking-wider">
              Submission Confirmed
            </div>
            <h2 className="mt-1 font-display text-2xl font-bold text-[#17243A]">
              Ticket <span className="font-mono-tabular">{submittedTicket.ticket_code}</span> Created
            </h2>
            <p className="mt-1 text-sm text-[#52657D]">
              Campus Operations has been notified and your report is queued for technician assignment.
            </p>
          </div>
        </div>

        <div className="mt-6 pt-6 border-t border-[#DCE5EA] grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div>
            <div className="text-xs text-[#7893AC]">Issue Title</div>
            <div className="mt-0.5 font-semibold text-[#17243A]">{submittedTicket.title}</div>
          </div>
          <div>
            <div className="text-xs text-[#7893AC]">Location</div>
            <div className="mt-0.5 font-medium text-[#17243A]">
              {submittedTicket.building} · {submittedTicket.floor} · {submittedTicket.room_lab}
            </div>
          </div>
          <div>
            <div className="text-xs text-[#7893AC]">Category & Priority</div>
            <div className="mt-1 flex items-center gap-3">
              <span className="text-xs font-semibold text-[#17243A]">{submittedTicket.category}</span>
              <span className="text-[#DCE5EA]">·</span>
              <PriorityLabel priority={submittedTicket.priority} />
            </div>
          </div>
          <div>
            <div className="text-xs text-[#7893AC]">Current Status</div>
            <div className="mt-1">
              <StatusLabel status={submittedTicket.status} />
            </div>
          </div>
        </div>

        <div className="mt-8 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => onSuccessTrackTicket(submittedTicket.id)}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#17243A] text-white text-sm font-semibold hover:bg-[#223554]"
          >
            <span>Track Ticket</span>
            <ArrowRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setSubmittedTicket(null);
              setTitle('');
              setDescription('');
              setRoomLab('');
              setEvidenceFiles([]);
              setAiSuggestion(null);
            }}
            className="px-4 py-2.5 rounded-lg bg-white border border-[#DCE5EA] text-sm font-medium text-[#17243A] hover:border-[#7893AC]"
          >
            Report Another Issue
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#17243A]">
            {draftTicket ? `Resume Draft (${draftTicket.ticket_code})` : 'Report a Campus Issue'}
          </h1>
          <p className="mt-1 text-sm text-[#52657D]">
            Provide precise location and symptom details so technicians can triage and resolve faster.
          </p>
        </div>
        <button
          type="button"
          onClick={handleAnalyzeWithAi}
          disabled={aiLoading}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#F3F1FA] border border-[#B8AEDB] text-xs font-semibold text-[#17243A] hover:bg-[#E9E4F7] transition-colors whitespace-nowrap shrink-0"
        >
          <Sparkles className="w-3.5 h-3.5 text-[#5D4C96]" />
          <span>{aiLoading ? 'Analyzing draft...' : 'Analyze with AI'}</span>
        </button>
      </div>

      {error && (
        <div role="alert" className="p-3.5 rounded-lg bg-[#FDF2F2] border border-[#F5C2C2] text-xs text-[#8C1D18] flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {draftSavedMsg && (
        <div className="p-3.5 rounded-lg bg-[#EFF6F3] border border-[#B8D4C7] text-xs text-[#263F37] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{draftSavedMsg}</span>
        </div>
      )}

      {/* INLINE AI SUGGESTIONS PANEL (User must review & apply before changes take effect) */}
      {aiSuggestion && (
        <div className="bg-white border border-[#B8AEDB] rounded-xl p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-[#5D4C96] flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                <span>AI Reporting Assistant · {aiSuggestion.modelName}</span>
              </div>
              <p className="mt-0.5 text-xs text-[#52657D]">{aiSuggestion.reasoning}</p>
            </div>
            <button
              type="button"
              onClick={() => setAiSuggestion(null)}
              aria-label="Dismiss AI suggestions"
              className="p-1 text-[#7893AC] hover:text-[#17243A]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-[#DCE5EA]">
            <div>
              <div className="text-[11px] font-semibold text-[#7893AC] uppercase">Suggested Title & Description</div>
              <div className="mt-1 text-xs font-semibold text-[#17243A]">{aiSuggestion.improvedTitle}</div>
              <p className="mt-1 text-xs text-[#52657D] leading-relaxed">{aiSuggestion.improvedDescription}</p>
              <button
                type="button"
                onClick={() => {
                  setTitle(aiSuggestion.improvedTitle);
                  setDescription(aiSuggestion.improvedDescription);
                }}
                className="mt-2.5 px-3 py-1.5 rounded-md bg-[#17243A] text-white text-xs font-medium hover:bg-[#223554]"
              >
                Apply Title & Description
              </button>
            </div>

            <div>
              <div className="text-[11px] font-semibold text-[#7893AC] uppercase">Suggested Classification</div>
              <div className="mt-1.5 flex items-center gap-3 text-xs">
                <span className="font-semibold text-[#17243A]">Category: {aiSuggestion.suggestedCategory}</span>
                <span className="text-[#DCE5EA]">·</span>
                <PriorityLabel priority={aiSuggestion.suggestedPriority} />
              </div>
              <button
                type="button"
                onClick={() => {
                  setCategory(aiSuggestion.suggestedCategory);
                  setPriority(aiSuggestion.suggestedPriority);
                }}
                className="mt-2.5 px-3 py-1.5 rounded-md bg-white border border-[#DCE5EA] text-xs font-semibold text-[#17243A] hover:border-[#17243A]"
              >
                Apply Category & Priority
              </button>

              {aiSuggestion.missingInformation.length > 0 && (
                <div className="mt-3 pt-3 border-t border-[#DCE5EA]">
                  <div className="text-[11px] font-semibold text-[#B45309]">Helpful Details Missing:</div>
                  <ul className="mt-1 space-y-1 text-xs text-[#52657D] list-disc list-inside">
                    {aiSuggestion.missingInformation.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* DUPLICATE ISSUE WARNING */}
      {duplicates.length > 0 && (
        <div className="bg-[#FFFBEB] border border-[#F59E0B] rounded-xl p-5">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-[#B45309] shrink-0 mt-0.5" />
            <div className="flex-1">
              <h3 className="text-sm font-bold text-[#17243A]">
                A similar issue has already been reported in this location.
              </h3>
              <p className="mt-1 text-xs text-[#52657D]">
                Would you like to view that ticket or continue creating a new one?
              </p>

              <div className="mt-3 space-y-2">
                {duplicates.map((dup) => (
                  <div
                    key={dup.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-lg bg-white border border-[#DCE5EA]"
                  >
                    <div>
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-mono-tabular font-semibold text-[#17243A]">{dup.ticket_code}</span>
                        <span className="text-[#DCE5EA]">·</span>
                        <StatusLabel status={dup.status} />
                        <span className="text-[#DCE5EA]">·</span>
                        <span className="text-[#7893AC]">{dup.building} ({dup.room_lab})</span>
                      </div>
                      <div className="mt-0.5 text-xs font-semibold text-[#17243A]">{dup.title}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSuccessTrackTicket(dup.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#17243A] text-white text-xs font-medium hover:bg-[#223554] whitespace-nowrap shrink-0"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>View Ticket</span>
                    </button>
                  </div>
                ))}
              </div>

              <div className="mt-3 flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setDuplicateAcknowledged(true)}
                  className={`px-3.5 py-1.5 rounded-md text-xs font-semibold border transition-colors ${
                    duplicateAcknowledged
                      ? 'bg-[#263F37] text-white border-[#263F37]'
                      : 'bg-white text-[#17243A] border-[#17243A] hover:bg-[#F7F8FA]'
                  }`}
                >
                  {duplicateAcknowledged ? 'Confirmed: Continue Creating New Ticket' : 'Continue Creating New Ticket'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MAIN FORM CARD */}
      <div className="bg-white border border-[#DCE5EA] rounded-xl p-6 sm:p-8 space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-[#17243A] mb-1.5">
              Issue Title <span className="text-[#9E2A2B]">*</span>
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Concise summary (e.g. Intermittent packet loss on Lab 2 workstations)"
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#F7F8FA] border border-[#DCE5EA] text-sm text-[#17243A] focus:bg-white focus:outline-none focus:border-[#17243A]"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-[#17243A] mb-1.5">
              Issue Description <span className="text-[#9E2A2B]">*</span>
            </label>
            <textarea
              required
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe exact symptoms, error messages, when it started, and how to reproduce..."
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#F7F8FA] border border-[#DCE5EA] text-sm text-[#17243A] focus:bg-white focus:outline-none focus:border-[#17243A]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#17243A] mb-1.5">
              Category <span className="text-[#9E2A2B]">*</span>
            </label>
            <select
              value={category}
              onChange={(e) => {
                setCategory(e.target.value as TicketCategory);
                setDynamicDetails({});
              }}
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#F7F8FA] border border-[#DCE5EA] text-sm text-[#17243A] focus:bg-white focus:outline-none focus:border-[#17243A]"
            >
              <option value="Hardware">Hardware</option>
              <option value="Software">Software</option>
              <option value="Network">Network</option>
              <option value="Facility">Facility</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#17243A] mb-1.5">
              Priority <span className="text-[#9E2A2B]">*</span>
            </label>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as TicketPriority)}
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#F7F8FA] border border-[#DCE5EA] text-sm text-[#17243A] focus:bg-white focus:outline-none focus:border-[#17243A]"
            >
              <option value="Low">Low</option>
              <option value="Medium">Medium</option>
              <option value="High">High</option>
              <option value="Critical">Critical</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#17243A] mb-1.5">
              Building <span className="text-[#9E2A2B]">*</span>
            </label>
            <select
              value={building}
              onChange={(e) => setBuilding(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#F7F8FA] border border-[#DCE5EA] text-sm text-[#17243A] focus:bg-white focus:outline-none focus:border-[#17243A]"
            >
              {BUILDINGS.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#17243A] mb-1.5">
              Floor <span className="text-[#9E2A2B]">*</span>
            </label>
            <select
              value={floor}
              onChange={(e) => setFloor(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#F7F8FA] border border-[#DCE5EA] text-sm text-[#17243A] focus:bg-white focus:outline-none focus:border-[#17243A]"
            >
              {FLOORS.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#17243A] mb-1.5">
              Room / Lab <span className="text-[#9E2A2B]">*</span>
            </label>
            <input
              type="text"
              required
              value={roomLab}
              onChange={(e) => setRoomLab(e.target.value)}
              placeholder="e.g. Lab 2, LH-104, Embedded Lab 203"
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#F7F8FA] border border-[#DCE5EA] text-sm text-[#17243A] focus:bg-white focus:outline-none focus:border-[#17243A]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#17243A] mb-1.5">
              Department <span className="text-[#9E2A2B]">*</span>
            </label>
            <select
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#F7F8FA] border border-[#DCE5EA] text-sm text-[#17243A] focus:bg-white focus:outline-none focus:border-[#17243A]"
            >
              {DEPARTMENTS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* DYNAMIC CATEGORY-SPECIFIC QUESTIONS */}
        <div className="pt-5 border-t border-[#DCE5EA]">
          <div className="text-xs font-semibold text-[#17243A] mb-3">
            {category} Specific Diagnostic Details
          </div>

          {category === 'Hardware' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs text-[#52657D] mb-1">Device Type</label>
                <input
                  type="text"
                  value={dynamicDetails.deviceType || ''}
                  onChange={(e) => setDyn('deviceType', e.target.value)}
                  placeholder="Projector / Workstation / Oscilloscope"
                  className="w-full px-3 py-2 rounded-lg bg-[#F7F8FA] border border-[#DCE5EA] text-xs"
                />
              </div>
              <div>
                <label className="block text-xs text-[#52657D] mb-1">Asset ID</label>
                <input
                  type="text"
                  value={dynamicDetails.assetId || ''}
                  onChange={(e) => setDyn('assetId', e.target.value)}
                  placeholder="e.g. AV-IB1-104"
                  className="w-full px-3 py-2 rounded-lg bg-[#F7F8FA] border border-[#DCE5EA] text-xs font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-xs text-[#52657D] mb-1">Equipment Name</label>
                <input
                  type="text"
                  value={dynamicDetails.equipmentName || ''}
                  onChange={(e) => setDyn('equipmentName', e.target.value)}
                  placeholder="e.g. Epson EB-L520U"
                  className="w-full px-3 py-2 rounded-lg bg-[#F7F8FA] border border-[#DCE5EA] text-xs"
                />
              </div>
            </div>
          )}

          {category === 'Software' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs text-[#52657D] mb-1">Application Name</label>
                <input
                  type="text"
                  value={dynamicDetails.applicationName || ''}
                  onChange={(e) => setDyn('applicationName', e.target.value)}
                  placeholder="e.g. MATLAB R2026a"
                  className="w-full px-3 py-2 rounded-lg bg-[#F7F8FA] border border-[#DCE5EA] text-xs"
                />
              </div>
              <div>
                <label className="block text-xs text-[#52657D] mb-1">Error Description / Code</label>
                <input
                  type="text"
                  value={dynamicDetails.errorDescription || ''}
                  onChange={(e) => setDyn('errorDescription', e.target.value)}
                  placeholder="e.g. FlexNet Error -15"
                  className="w-full px-3 py-2 rounded-lg bg-[#F7F8FA] border border-[#DCE5EA] text-xs"
                />
              </div>
              <div>
                <label className="block text-xs text-[#52657D] mb-1">Operating System</label>
                <input
                  type="text"
                  value={dynamicDetails.operatingSystem || ''}
                  onChange={(e) => setDyn('operatingSystem', e.target.value)}
                  placeholder="e.g. Ubuntu 24.04 / Windows 11"
                  className="w-full px-3 py-2 rounded-lg bg-[#F7F8FA] border border-[#DCE5EA] text-xs"
                />
              </div>
            </div>
          )}

          {category === 'Network' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs text-[#52657D] mb-1">Wi-Fi or LAN</label>
                <select
                  value={dynamicDetails.connectionType || 'Wi-Fi'}
                  onChange={(e) => setDyn('connectionType', e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#F7F8FA] border border-[#DCE5EA] text-xs"
                >
                  <option value="Wi-Fi">Wi-Fi (Wireless)</option>
                  <option value="LAN">Wired Ethernet / LAN</option>
                  <option value="Both">Both Wi-Fi & LAN</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-[#52657D] mb-1">Network Location / Jack ID</label>
                <input
                  type="text"
                  value={dynamicDetails.networkLocation || ''}
                  onChange={(e) => setDyn('networkLocation', e.target.value)}
                  placeholder="e.g. Port 14 / AP-IB2-04"
                  className="w-full px-3 py-2 rounded-lg bg-[#F7F8FA] border border-[#DCE5EA] text-xs"
                />
              </div>
              <div>
                <label className="block text-xs text-[#52657D] mb-1">Connectivity Problem</label>
                <input
                  type="text"
                  value={dynamicDetails.connectivityProblem || ''}
                  onChange={(e) => setDyn('connectivityProblem', e.target.value)}
                  placeholder="Packet loss / No DHCP / Auth loop"
                  className="w-full px-3 py-2 rounded-lg bg-[#F7F8FA] border border-[#DCE5EA] text-xs"
                />
              </div>
            </div>
          )}

          {category === 'Facility' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs text-[#52657D] mb-1">Facility Type</label>
                <select
                  value={dynamicDetails.facilityType || 'Electrical & Power'}
                  onChange={(e) => setDyn('facilityType', e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#F7F8FA] border border-[#DCE5EA] text-xs"
                >
                  <option value="Electrical & Power">Electrical & Power</option>
                  <option value="HVAC / Ventilation">HVAC / Ventilation</option>
                  <option value="Lighting">Lighting</option>
                  <option value="Plumbing & Water">Plumbing & Water</option>
                  <option value="Furniture & Access">Furniture & Access</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-[#52657D] mb-1">Confirmed Building Zone</label>
                <input
                  type="text"
                  value={dynamicDetails.facilityBuilding || building}
                  onChange={(e) => setDyn('facilityBuilding', e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#F7F8FA] border border-[#DCE5EA] text-xs"
                />
              </div>
              <div>
                <label className="block text-xs text-[#52657D] mb-1">Specific Room / Zone</label>
                <input
                  type="text"
                  value={dynamicDetails.facilityRoom || roomLab}
                  onChange={(e) => setDyn('facilityRoom', e.target.value)}
                  placeholder="e.g. Bench #4 / Reading Zone B"
                  className="w-full px-3 py-2 rounded-lg bg-[#F7F8FA] border border-[#DCE5EA] text-xs"
                />
              </div>
            </div>
          )}
        </div>

        {/* EXPANDABLE EVIDENCE & ADDITIONAL DETAILS */}
        <div className="pt-5 border-t border-[#DCE5EA]">
          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="w-full flex items-center justify-between text-left py-1 text-xs font-semibold text-[#17243A]"
          >
            <span>Evidence Upload, Impact & Additional Options (Optional)</span>
            {showAdvanced ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>

          {showAdvanced && (
            <div className="mt-4 space-y-5">
              <div>
                <label className="block text-xs font-semibold text-[#17243A] mb-1.5">
                  Photo or Video Evidence (JPG, PNG, WEBP, GIF, MP4, WEBM · max 10MB)
                </label>
                <label className="flex items-center justify-center gap-2 px-4 py-4 rounded-lg border border-dashed border-[#7893AC] bg-[#F7F8FA] hover:bg-white cursor-pointer text-xs text-[#52657D] transition-colors">
                  <Upload className="w-4 h-4 text-[#17243A]" />
                  <span>{uploading ? 'Uploading files...' : 'Click to upload photo or video evidence'}</span>
                  <input
                    type="file"
                    multiple
                    accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                </label>

                {evidenceFiles.length > 0 && (
                  <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {evidenceFiles.map((file, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[#F7F8FA] border border-[#DCE5EA] text-xs"
                      >
                        <div className="truncate font-medium text-[#17243A]">{file.file_name}</div>
                        <button
                          type="button"
                          onClick={() => setEvidenceFiles((prev) => prev.filter((_, i) => i !== idx))}
                          className="text-[#7893AC] hover:text-[#9E2A2B]"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#17243A] mb-1.5">
                    Impact Assessment
                  </label>
                  <input
                    type="text"
                    value={impactAssessment}
                    onChange={(e) => setImpactAssessment(e.target.value)}
                    placeholder="e.g. Affects 45 students in scheduled lab"
                    className="w-full px-3.5 py-2 rounded-lg bg-[#F7F8FA] border border-[#DCE5EA] text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#17243A] mb-1.5">
                    Urgency Justification
                  </label>
                  <input
                    type="text"
                    value={urgencyJustification}
                    onChange={(e) => setUrgencyJustification(e.target.value)}
                    placeholder="e.g. Lab practical assessment tomorrow morning"
                    className="w-full px-3.5 py-2 rounded-lg bg-[#F7F8FA] border border-[#DCE5EA] text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
                <div>
                  <label className="block text-xs font-semibold text-[#17243A] mb-1.5">
                    Preferred Contact Method
                  </label>
                  <select
                    value={preferredContact}
                    onChange={(e) => setPreferredContact(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-lg bg-[#F7F8FA] border border-[#DCE5EA] text-xs"
                  >
                    <option value="In-App Notification">In-App Notification</option>
                    <option value="Email & In-App">College Email & In-App</option>
                    <option value="Phone Call">Phone Call</option>
                  </select>
                </div>

                <label className="inline-flex items-start gap-2.5 pt-4 cursor-pointer text-xs text-[#17243A]">
                  <input
                    type="checkbox"
                    checked={isConfidential}
                    onChange={(e) => setIsConfidential(e.target.checked)}
                    className="mt-0.5 rounded border-[#DCE5EA]"
                  />
                  <span>
                    <span className="font-semibold block">Confidential Reporting</span>
                    <span className="text-[#7893AC]">Masks your identity from technicians and department feeds.</span>
                  </span>
                </label>
              </div>
            </div>
          )}
        </div>

        {/* SUBMIT & DRAFT ACTIONS */}
        <div className="pt-5 border-t border-[#DCE5EA] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {onCancel && (
              <button
                type="button"
                onClick={onCancel}
                className="px-4 py-2 rounded-lg border border-[#DCE5EA] text-xs font-semibold text-[#52657D] hover:text-[#17243A]"
              >
                Cancel
              </button>
            )}
            <button
              type="button"
              disabled={submitting}
              onClick={() => handleSubmit(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-white border border-[#DCE5EA] text-xs font-semibold text-[#17243A] hover:border-[#7893AC]"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Save as Draft</span>
            </button>
          </div>

          <button
            type="button"
            disabled={submitting || uploading}
            onClick={() => handleSubmit(false)}
            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-[#17243A] text-white text-sm font-semibold hover:bg-[#223554] disabled:opacity-60"
          >
            <span>{submitting ? 'Submitting Ticket...' : 'Submit Issue Ticket'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
