import React from 'react';
import { CheckCircle2, Clock, CircleDot, Wrench, AlertTriangle, ArrowUpRight, Minus } from 'lucide-react';
import { TicketPriority, TicketStatus } from '../types';

export const StatusLabel: React.FC<{ status: TicketStatus | string }> = ({ status }) => {
  switch (status) {
    case 'OPEN':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#17243A] whitespace-nowrap">
          <CircleDot className="w-3.5 h-3.5 text-[#7893AC]" />
          <span>Open</span>
        </span>
      );
    case 'ASSIGNED':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#17243A] whitespace-nowrap">
          <Clock className="w-3.5 h-3.5 text-[#64579B]" />
          <span>Assigned</span>
        </span>
      );
    case 'IN PROGRESS':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#9A5B13] whitespace-nowrap">
          <Wrench className="w-3.5 h-3.5 text-[#C27803]" />
          <span>In Progress</span>
        </span>
      );
    case 'RESOLVED':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#263F37] whitespace-nowrap">
          <CheckCircle2 className="w-3.5 h-3.5 text-[#263F37]" />
          <span>Resolved</span>
        </span>
      );
    default:
      return <span className="text-xs font-medium text-[#7893AC]">{status}</span>;
  }
};

export const PriorityLabel: React.FC<{ priority: TicketPriority | string }> = ({ priority }) => {
  switch (priority) {
    case 'Critical':
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#9E2A2B] whitespace-nowrap">
          <AlertTriangle className="w-3.5 h-3.5" />
          <span>Critical</span>
        </span>
      );
    case 'High':
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#B45309] whitespace-nowrap">
          <ArrowUpRight className="w-3.5 h-3.5" />
          <span>High</span>
        </span>
      );
    case 'Medium':
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-[#17243A] whitespace-nowrap">
          <Minus className="w-3.5 h-3.5 text-[#7893AC]" />
          <span>Medium</span>
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-[#7893AC] whitespace-nowrap">
          <Minus className="w-3.5 h-3.5" />
          <span>Low</span>
        </span>
      );
  }
};

export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
