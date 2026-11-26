import { GoogleGenAI, Type } from '@google/genai';

export interface DraftAnalysisInput {
  title: string;
  description: string;
  category?: string;
  building?: string;
  floor?: string;
  room_lab?: string;
  dynamic_details?: Record<string, string>;
}

export interface DraftAnalysisResult {
  mode: 'gemini' | 'rule-based-fallback';
  modelName: string;
  improvedTitle: string;
  improvedDescription: string;
  suggestedCategory: 'Hardware' | 'Software' | 'Network' | 'Facility';
  suggestedPriority: 'Low' | 'Medium' | 'High' | 'Critical';
  missingInformation: string[];
  reasoning: string;
}

export interface SmartSearchResult {
  mode: 'gemini' | 'rule-based-fallback';
  modelName: string;
  filters: {
    category?: string;
    priority?: string;
    status?: string;
    building?: string;
    keywords?: string;
  };
  explanation: string;
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function ruleBasedAnalyze(input: DraftAnalysisInput): DraftAnalysisResult {
  const combined = `${input.title} ${input.description}`.toLowerCase();

  let suggestedCategory: DraftAnalysisResult['suggestedCategory'] = 'Facility';
  if (/wifi|wi-fi|lan|ethernet|network|packet|router|switch|dns|internet|vpn|dhcp/.test(combined)) {
    suggestedCategory = 'Network';
  } else if (/matlab|software|app|crash|login|license|ubuntu|windows|macos|error|ide|compiler|python|portal/.test(combined)) {
    suggestedCategory = 'Software';
  } else if (/projector|monitor|keyboard|mouse|printer|pc|laptop|oscilloscope|hdmi|speaker|microphone|hardware|server/.test(combined)) {
    suggestedCategory = 'Hardware';
  }

  let suggestedPriority: DraftAnalysisResult['suggestedPriority'] = 'Medium';
  if (/spark|smoke|fire|outage|entire lab|critical|exam|urgent|emergency|shock|tripping/.test(combined)) {
    suggestedPriority = 'Critical';
  } else if (/broken|cannot|blocked|failing|dropping|down|unusable|lecture/.test(combined)) {
    suggestedPriority = 'High';
  } else if (/minor|cosmetic|slow|flicker|chair/.test(combined)) {
    suggestedPriority = 'Low';
  }

  const missing: string[] = [];
  if (!input.room_lab?.trim()) missing.push('Exact room or lab identifier (e.g., Lab 2, LH-104)');
  if (!input.building?.trim()) missing.push('Campus building name');
  if (input.description.trim().length < 35) missing.push('Observed symptoms, frequency, and error messages');
  if (suggestedCategory === 'Hardware' && !input.dynamic_details?.assetId) {
    missing.push('Hardware Asset ID or equipment model');
  }
  if (suggestedCategory === 'Software' && !input.dynamic_details?.operatingSystem) {
    missing.push('Operating system and exact error code');
  }
  if (suggestedCategory === 'Network' && !input.dynamic_details?.connectionType) {
    missing.push('Connection type (Wi-Fi vs. wired LAN)');
  }
  if (!/affect|student|class|bench|impact/i.test(combined)) {
    missing.push('Number of affected seats or classes');
  }

  const cleanTitle = input.title.trim()
    ? input.title.trim().charAt(0).toUpperCase() + input.title.trim().slice(1)
    : `${suggestedCategory} issue reported${input.room_lab ? ` in ${input.room_lab}` : ''}`;

  const locationContext = [input.building, input.floor, input.room_lab].filter(Boolean).join(', ');
  const improvedDescription = input.description.trim()
    ? `${input.description.trim().replace(/\s+/g, ' ')}${locationContext ? ` (Location: ${locationContext}.)` : ''} Please verify affected equipment and reproduce during active lab hours.`
    : 'Describe what failed, when it started, any error text shown, and how many users are impacted.';

  return {
    mode: 'rule-based-fallback',
    modelName: 'TIXO Local Rule Analyzer',
    improvedTitle: cleanTitle,
    improvedDescription,
    suggestedCategory,
    suggestedPriority,
    missingInformation: missing,
    reasoning: 'Analyzed locally using keyword, location, and category heuristics (no Gemini API key configured).',
  };
}

export async function analyzeReportDraft(input: DraftAnalysisInput): Promise<DraftAnalysisResult> {
  const ai = getGeminiClient();
  if (!ai) {
    return ruleBasedAnalyze(input);
  }

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Analyze this campus issue draft and return structured improvements:
Title: ${input.title}
Description: ${input.description}
Current Category: ${input.category || 'Unspecified'}
Building: ${input.building || 'Unspecified'}
Floor: ${input.floor || 'Unspecified'}
Room/Lab: ${input.room_lab || 'Unspecified'}
Extra Fields: ${JSON.stringify(input.dynamic_details || {})}`,
      config: {
        systemInstruction:
          'You are TIXO, a concise campus IT & facility triage assistant. Improve clarity without inventing false facts. Suggest the best category among Hardware, Software, Network, Facility and priority among Low, Medium, High, Critical. List concrete missing details helpful to a campus technician.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            improvedTitle: { type: Type.STRING },
            improvedDescription: { type: Type.STRING },
            suggestedCategory: { type: Type.STRING },
            suggestedPriority: { type: Type.STRING },
            missingInformation: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            reasoning: { type: Type.STRING },
          },
          required: [
            'improvedTitle',
            'improvedDescription',
            'suggestedCategory',
            'suggestedPriority',
            'missingInformation',
            'reasoning',
          ],
        },
      },
    });

    const parsed = JSON.parse((response.text || '{}').trim());
    const validCat = ['Hardware', 'Software', 'Network', 'Facility'].includes(parsed.suggestedCategory)
      ? parsed.suggestedCategory
      : 'Facility';
    const validPri = ['Low', 'Medium', 'High', 'Critical'].includes(parsed.suggestedPriority)
      ? parsed.suggestedPriority
      : 'Medium';

    return {
      mode: 'gemini',
      modelName: 'gemini-4-hydrogen',
      improvedTitle: parsed.improvedTitle || input.title,
      improvedDescription: parsed.improvedDescription || input.description,
      suggestedCategory: validCat,
      suggestedPriority: validPri,
      missingInformation: Array.isArray(parsed.missingInformation) ? parsed.missingInformation : [],
      reasoning: parsed.reasoning || 'Generated by Gemini 4 Hydrogen.',
    };
  } catch (err) {
    console.warn('Gemini draft analysis failed, falling back to local analyzer:', err);
    return ruleBasedAnalyze(input);
  }
}

function ruleBasedSmartSearch(query: string): SmartSearchResult {
  const q = query.toLowerCase();
  const filters: SmartSearchResult['filters'] = {};

  if (/\bhardware\b|projector|hdmi|printer|oscilloscope|monitor|pc\b/.test(q)) filters.category = 'Hardware';
  else if (/\bsoftware\b|matlab|license|ubuntu|windows|app|crash/.test(q)) filters.category = 'Software';
  else if (/\bnetwork\b|wifi|wi-fi|lan|switch|packet|internet/.test(q)) filters.category = 'Network';
  else if (/\bfacility\b|hvac|ac\b|cooling|breaker|power|electrical|light|chair/.test(q)) filters.category = 'Facility';

  if (/\bcritical\b|urgent|emergency/.test(q)) filters.priority = 'Critical';
  else if (/\bhigh\b|high-priority/.test(q)) filters.priority = 'High';
  else if (/\bmedium\b/.test(q)) filters.priority = 'Medium';
  else if (/\blow\b/.test(q)) filters.priority = 'Low';

  if (/\bopen\b|unassigned|pending/.test(q)) filters.status = 'OPEN';
  else if (/\bassigned\b/.test(q)) filters.status = 'ASSIGNED';
  else if (/in progress|in-progress|working|active/.test(q)) filters.status = 'IN PROGRESS';
  else if (/\bresolved\b|closed|fixed|done/.test(q)) filters.status = 'RESOLVED';

  if (/innovation/.test(q)) filters.building = 'Innovation Block';
  else if (/science/.test(q)) filters.building = 'Science Wing';
  else if (/library/.test(q)) filters.building = 'Central Library';
  else if (/annex|engineering/.test(q)) filters.building = 'Engineering Annex';

  const stopWords = new Set([
    'show', 'find', 'get', 'all', 'list', 'me', 'the', 'issues', 'tickets', 'ticket', 'issue',
    'in', 'on', 'at', 'with', 'for', 'high', 'high-priority', 'priority', 'low', 'medium', 'critical',
    'hardware', 'software', 'network', 'facility', 'open', 'assigned', 'progress', 'resolved',
    'innovation', 'block', 'science', 'wing', 'central', 'library', 'engineering', 'annex',
  ]);
  const tokens = query
    .replace(/[^\w\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 1 && !stopWords.has(w.toLowerCase()));

  if (tokens.length > 0) {
    filters.keywords = tokens.join(' ');
  }

  return {
    mode: 'rule-based-fallback',
    modelName: 'TIXO Local Query Parser',
    filters,
    explanation: 'Parsed natural-language filters locally using campus taxonomy rules (no Gemini API key configured).',
  };
}

export async function parseSmartSearch(query: string): Promise<SmartSearchResult> {
  const ai = getGeminiClient();
  if (!ai) {
    return ruleBasedSmartSearch(query);
  }

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Convert this natural-language campus ticket search query into structured filter fields:
Query: "${query}"`,
      config: {
        systemInstruction:
          'Extract optional filters from the query. Category must be one of Hardware, Software, Network, Facility or empty. Priority must be Low, Medium, High, Critical or empty. Status must be OPEN, ASSIGNED, IN PROGRESS, RESOLVED or empty. Building can be Innovation Block, Science Wing, Central Library, Engineering Annex or empty. Keywords should hold remaining location/room/symptom terms like "Lab 2" or "projector".',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            category: { type: Type.STRING },
            priority: { type: Type.STRING },
            status: { type: Type.STRING },
            building: { type: Type.STRING },
            keywords: { type: Type.STRING },
            explanation: { type: Type.STRING },
          },
          required: ['explanation'],
        },
      },
    });

    const parsed = JSON.parse((response.text || '{}').trim());
    return {
      mode: 'gemini',
      modelName: 'gemini-4-hydrogen',
      filters: {
        category: ['Hardware', 'Software', 'Network', 'Facility'].includes(parsed.category) ? parsed.category : undefined,
        priority: ['Low', 'Medium', 'High', 'Critical'].includes(parsed.priority) ? parsed.priority : undefined,
        status: ['OPEN', 'ASSIGNED', 'IN PROGRESS', 'RESOLVED'].includes(parsed.status) ? parsed.status : undefined,
        building: parsed.building || undefined,
        keywords: parsed.keywords || undefined,
      },
      explanation: parsed.explanation || 'Parsed with Gemini 4 Hydrogen.',
    };
  } catch (err) {
    console.warn('Gemini smart search failed, falling back to local parser:', err);
    return ruleBasedSmartSearch(query);
  }
}

export async function chatAssistant(params: {
  message: string;
  role: string;
  userName: string;
  ticketSummaryContext: string;
}): Promise<{ mode: 'gemini' | 'rule-based-fallback'; reply: string }> {
  const ai = getGeminiClient();
  if (!ai) {
    const msg = params.message.toLowerCase();
    let reply = '';
    if (/report|how.*submit|new ticket|create/.test(msg)) {
      reply =
        'Open "Report Issue" from the left sidebar, fill in the title, description, category, priority, and exact Building/Floor/Room. TIXO will automatically check for duplicate reports at that location before submitting.';
    } else if (/reopen|persist|still broken/.test(msg)) {
      reply =
        'Open the resolved ticket from "My Tickets", select "Request Reopening", enter the reason why the issue persists, and attach optional evidence. An admin or the assigned technician will review your request.';
    } else if (/status|track|timeline/.test(msg)) {
      reply =
        'Every TIXO ticket moves sequentially through OPEN -> ASSIGNED -> IN PROGRESS -> RESOLVED. Click any ticket row to inspect its append-only activity timeline.';
    } else if (/assign|technician|workload/.test(msg)) {
      reply =
        params.role === 'admin'
          ? 'In the Admin Dashboard or Ticket Detail page, choose a verified Technician from the roster to assign or reassign a ticket. Reassignments and returns always require a documented reason.'
          : 'Only Campus Admins can assign or reassign technicians. Once assigned, your ticket timeline updates immediately.';
    } else {
      reply = `Hi ${params.userName}. You are signed in as ${params.role}. ${params.ticketSummaryContext} Ask me about reporting an issue, tracking ticket status, duplicate checks, or reopening a resolved ticket.`;
    }
    return { mode: 'rule-based-fallback', reply };
  }

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `User (${params.userName}, role: ${params.role}) asks: "${params.message}"\nVisible context: ${params.ticketSummaryContext}`,
      config: {
        systemInstruction:
          'You are TIXO Campus Assistant. Be concise, friendly, and practical (2-4 sentences max). Never fabricate ticket IDs or claim emails were sent if not configured. Help users report, track, assign, or resolve campus issues based on their role.',
      },
    });
    return {
      mode: 'gemini',
      reply: (response.text || 'How can I help with your campus ticket today?').trim(),
    };
  } catch (err) {
    console.warn('Gemini chat failed, using fallback:', err);
    return {
      mode: 'rule-based-fallback',
      reply: `I am currently running in local assistance mode. ${params.ticketSummaryContext} Use the left sidebar to report issues, search tickets, or inspect timelines.`,
    };
  }
}
