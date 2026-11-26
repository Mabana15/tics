import React, { useState } from 'react';
import { MessageSquare, Send, X, Sparkles } from 'lucide-react';
import { apiFetch } from '../api';
import { User } from '../types';

interface FloatingAiAssistantProps {
  user: User;
}

interface ChatMessage {
  sender: 'user' | 'assistant';
  text: string;
  mode?: string;
}

export const FloatingAiAssistant: React.FC<FloatingAiAssistantProps> = ({ user }) => {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      sender: 'assistant',
      text: `Hello ${user.full_name}. Ask me how to report an issue, check ticket lifecycle rules, or search campus tickets.`,
    },
  ]);

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || loading) return;

    setMessages((prev) => [...prev, { sender: 'user', text: trimmed }]);
    setInput('');
    setLoading(true);
    try {
      const res = await apiFetch<{ mode: string; reply: string }>('/api/ai/chat', {
        method: 'POST',
        body: JSON.stringify({ message: trimmed }),
      });
      setMessages((prev) => [
        ...prev,
        {
          sender: 'assistant',
          text: res.reply,
          mode: res.mode === 'gemini' ? 'Gemini 4 Hydrogen' : 'Local Rule Assistant',
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        { sender: 'assistant', text: 'Unable to reach assistant right now. Please try again.' },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed bottom-5 right-5 z-40">
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-[#17243A] text-white text-xs font-semibold shadow-lg hover:bg-[#223554] transition-transform hover:-translate-y-0.5"
        >
          <MessageSquare className="w-4 h-4 text-[#B8AEDB]" />
          <span>TIXO Assistant</span>
        </button>
      ) : (
        <div className="w-80 sm:w-96 bg-white border border-[#DCE5EA] rounded-xl shadow-xl overflow-hidden flex flex-col max-h-[460px]">
          <div className="px-4 py-3 bg-[#17243A] text-white flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-semibold">
              <Sparkles className="w-4 h-4 text-[#B8AEDB]" />
              <span>TIXO Assistant</span>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close assistant"
              className="p-1 text-[#DCE5EA] hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 p-4 space-y-3 overflow-y-auto bg-[#F7F8FA]">
            {messages.map((m, idx) => (
              <div
                key={idx}
                className={`flex flex-col ${m.sender === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[85%] px-3.5 py-2.5 rounded-xl text-xs leading-relaxed ${
                    m.sender === 'user'
                      ? 'bg-[#17243A] text-white'
                      : 'bg-white border border-[#DCE5EA] text-[#17243A]'
                  }`}
                >
                  {m.text}
                </div>
                {m.mode && (
                  <span className="mt-1 text-[10px] text-[#7893AC]">{m.mode}</span>
                )}
              </div>
            ))}
            {loading && <div className="text-xs text-[#7893AC]">Thinking...</div>}
          </div>

          <form onSubmit={sendMessage} className="p-3 bg-white border-t border-[#DCE5EA] flex gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about tickets or reporting..."
              className="flex-1 px-3 py-2 rounded-lg bg-[#F7F8FA] border border-[#DCE5EA] text-xs focus:bg-white focus:outline-none focus:border-[#17243A]"
            />
            <button
              type="submit"
              disabled={loading}
              aria-label="Send message"
              className="p-2 rounded-lg bg-[#17243A] text-white hover:bg-[#223554]"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
