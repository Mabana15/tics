import React, { useEffect, useState } from 'react';
import { Search, Sparkles, SlidersHorizontal, ArrowRight } from 'lucide-react';
import { apiFetch } from '../api';
import { Ticket, User } from '../types';
import { formatShortDate, PriorityLabel, StatusLabel } from './StatusText';

interface SearchFilterViewProps {
  user: User;
  initialQuery?: string;
  onSelectTicket: (ticketId: number) => void;
}

export const SearchFilterView: React.FC<SearchFilterViewProps> = ({
  user,
  initialQuery = '',
  onSelectTicket,
}) => {
  const [basicQuery, setBasicQuery] = useState(initialQuery);
  const [category, setCategory] = useState('');
  const [priority, setPriority] = useState('');
  const [status, setStatus] = useState('');
  const [building, setBuilding] = useState('');
  const [department, setDepartment] = useState('');

  const [smartQuery, setSmartQuery] = useState('');
  const [smartMeta, setSmartMeta] = useState<{
    mode: string;
    modelName: string;
    explanation: string;
    filters: Record<string, string | undefined>;
  } | null>(null);

  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(false);

  const runStandardSearch = async () => {
    setLoading(true);
    setSmartMeta(null);
    try {
      const params = new URLSearchParams();
      if (basicQuery.trim()) params.set('q', basicQuery.trim());
      if (category) params.set('category', category);
      if (priority) params.set('priority', priority);
      if (status) params.set('status', status);
      if (building) params.set('building', building);
      if (department) params.set('department', department);
      const res = await apiFetch<{ tickets: Ticket[] }>(`/api/tickets?${params.toString()}`);
      setTickets(res.tickets || []);
    } finally {
      setLoading(false);
    }
  };

  const runSmartSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!smartQuery.trim()) return;
    setLoading(true);
    try {
      const res = await apiFetch<{
        mode: string;
        modelName: string;
        explanation: string;
        filters: Record<string, string | undefined>;
        tickets: Ticket[];
      }>('/api/ai/smart-search', {
        method: 'POST',
        body: JSON.stringify({ query: smartQuery }),
      });
      setSmartMeta({
        mode: res.mode,
        modelName: res.modelName,
        explanation: res.explanation,
        filters: res.filters,
      });
      setTickets(res.tickets || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    runStandardSearch();
  }, [category, priority, status, building, department]);

  useEffect(() => {
    if (initialQuery) {
      setBasicQuery(initialQuery);
    }
  }, [initialQuery]);

  const roleScopeNote =
    user.role === 'admin'
      ? 'Showing all campus tickets'
      : user.role === 'technician'
      ? 'Scoped strictly to tickets assigned to you'
      : 'Scoped strictly to tickets reported by you';

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#17243A]">Search & Filter Tickets</h1>
          <p className="mt-1 text-xs text-[#7893AC]">{roleScopeNote}</p>
        </div>
      </div>

      {/* LEVEL 3: AI SMART NATURAL-LANGUAGE SEARCH */}
      <div className="bg-white border border-[#B8AEDB] rounded-xl p-5">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#17243A] mb-2.5">
          <Sparkles className="w-4 h-4 text-[#5D4C96]" />
          <span>AI Smart Search (Natural Language)</span>
        </div>
        <form onSubmit={runSmartSearch} className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={smartQuery}
            onChange={(e) => setSmartQuery(e.target.value)}
            placeholder='Try: "Show high-priority network issues in Lab 2" or "open hardware tickets"'
            className="flex-1 px-3.5 py-2.5 rounded-lg bg-[#F7F8FA] border border-[#DCE5EA] text-sm focus:bg-white focus:outline-none focus:border-[#17243A]"
          />
          <button
            type="submit"
            disabled={loading}
            className="px-5 py-2.5 rounded-lg bg-[#17243A] text-white text-xs font-semibold hover:bg-[#223554] whitespace-nowrap"
          >
            Run Smart Search
          </button>
        </form>

        {smartMeta && (
          <div className="mt-3 pt-3 border-t border-[#DCE5EA] text-xs text-[#52657D] flex flex-wrap items-center gap-2">
            <span className="font-semibold text-[#17243A]">{smartMeta.modelName}:</span>
            <span>{smartMeta.explanation}</span>
            {Object.entries(smartMeta.filters)
              .filter(([, v]) => Boolean(v))
              .map(([k, v]) => (
                <span key={k} className="font-mono-tabular text-[11px] text-[#17243A]">
                  · {k}: {v}
                </span>
              ))}
          </div>
        )}
      </div>

      {/* LEVEL 1 & 2: BASIC SEARCH + ADVANCED FILTERS */}
      <div className="bg-white border border-[#DCE5EA] rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#7893AC] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={basicQuery}
              onChange={(e) => setBasicQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && runStandardSearch()}
              placeholder="Search by Ticket ID (e.g. TIXO-2026-0002), title, or room..."
              className="w-full pl-10 pr-4 py-2 rounded-lg bg-[#F7F8FA] border border-[#DCE5EA] text-sm focus:bg-white focus:outline-none focus:border-[#17243A]"
            />
          </div>
          <button
            type="button"
            onClick={runStandardSearch}
            className="px-4 py-2 rounded-lg bg-white border border-[#17243A] text-xs font-semibold text-[#17243A] hover:bg-[#F7F8FA] whitespace-nowrap"
          >
            Search
          </button>
        </div>

        <div className="flex items-center gap-2 text-xs font-semibold text-[#7893AC]">
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span>Advanced Filters</span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="px-3 py-2 rounded-lg bg-[#F7F8FA] border border-[#DCE5EA] text-xs"
          >
            <option value="">All Categories</option>
            <option value="Hardware">Hardware</option>
            <option value="Software">Software</option>
            <option value="Network">Network</option>
            <option value="Facility">Facility</option>
          </select>

          <select
            value={priority}
            onChange={(e) => setPriority(e.target.value)}
            className="px-3 py-2 rounded-lg bg-[#F7F8FA] border border-[#DCE5EA] text-xs"
          >
            <option value="">All Priorities</option>
            <option value="Critical">Critical</option>
            <option value="High">High</option>
            <option value="Medium">Medium</option>
            <option value="Low">Low</option>
          </select>

          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="px-3 py-2 rounded-lg bg-[#F7F8FA] border border-[#DCE5EA] text-xs"
          >
            <option value="">All Statuses</option>
            <option value="OPEN">OPEN</option>
            <option value="ASSIGNED">ASSIGNED</option>
            <option value="IN PROGRESS">IN PROGRESS</option>
            <option value="RESOLVED">RESOLVED</option>
          </select>

          <select
            value={building}
            onChange={(e) => setBuilding(e.target.value)}
            className="px-3 py-2 rounded-lg bg-[#F7F8FA] border border-[#DCE5EA] text-xs"
          >
            <option value="">All Buildings</option>
            <option value="Innovation Block">Innovation Block</option>
            <option value="Science Wing">Science Wing</option>
            <option value="Central Library">Central Library</option>
            <option value="Engineering Annex">Engineering Annex</option>
          </select>

          <input
            type="text"
            value={department}
            onChange={(e) => setDepartment(e.target.value)}
            placeholder="Department..."
            className="px-3 py-2 rounded-lg bg-[#F7F8FA] border border-[#DCE5EA] text-xs"
          />
        </div>
      </div>

      {/* RESULTS TABLE */}
      <div className="bg-white border border-[#DCE5EA] rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#DCE5EA] flex items-center justify-between text-xs">
          <span className="font-semibold text-[#17243A] tabular-nums">
            {loading ? 'Searching...' : `${tickets.length} matching ticket(s)`}
          </span>
          {(basicQuery || category || priority || status || building || department || smartMeta) && (
            <button
              type="button"
              onClick={() => {
                setBasicQuery('');
                setCategory('');
                setPriority('');
                setStatus('');
                setBuilding('');
                setDepartment('');
                setSmartQuery('');
                setSmartMeta(null);
              }}
              className="text-[#7893AC] hover:text-[#17243A] font-medium"
            >
              Reset all filters
            </button>
          )}
        </div>

        {tickets.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#7893AC]">
            No tickets match your current search criteria.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#DCE5EA] text-[11px] font-semibold uppercase tracking-wider text-[#7893AC] bg-[#F7F8FA]">
                  <th className="py-2.5 px-4">Ticket ID</th>
                  <th className="py-2.5 px-4">Issue</th>
                  <th className="py-2.5 px-4">Location</th>
                  <th className="py-2.5 px-4">Category</th>
                  <th className="py-2.5 px-4">Priority</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Updated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE5EA] text-xs">
                {tickets.map((t) => (
                  <tr
                    key={t.id}
                    onClick={() => onSelectTicket(t.id)}
                    className="hover:bg-[#F7F8FA] cursor-pointer transition-colors"
                  >
                    <td className="py-3 px-4 font-mono-tabular font-semibold text-[#17243A] whitespace-nowrap">
                      {t.ticket_code}
                    </td>
                    <td className="py-3 px-4 font-medium text-[#17243A] max-w-xs truncate">
                      {t.title}
                    </td>
                    <td className="py-3 px-4 text-[#52657D] whitespace-nowrap">
                      {t.building} · {t.room_lab}
                    </td>
                    <td className="py-3 px-4 text-[#52657D] whitespace-nowrap">{t.category}</td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <PriorityLabel priority={t.priority} />
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <StatusLabel status={t.status} />
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular text-[#7893AC] whitespace-nowrap">
                      <span className="inline-flex items-center gap-1">
                        {formatShortDate(t.updated_at)}
                        <ArrowRight className="w-3 h-3" />
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
