import { GoogleGenAI, Type } from '@google/genai';
import { db } from './db.ts';

function getAiClient(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured on the server. Add your Gemini API key in Secrets to use the Community AI Assistant.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export interface AssistantActionResult {
  reply: string;
  pollSuggestion?: { question: string; options: string[] } | null;
  eventSuggestion?: { title: string; description: string; eventDate: string; eventTime: string } | null;
}

export async function runCommunityAssistant(params: {
  communityId: string;
  channelId: string;
  requesterUsername: string;
  requesterDisplayName: string;
  prompt: string;
  task?: 'chat' | 'summarize' | 'welcome' | 'rules' | 'poll' | 'event';
}): Promise<AssistantActionResult> {
  const community = db.prepare(`SELECT * FROM communities WHERE id = ?`).get(params.communityId) as any;
  if (!community) {
    throw new Error('Community not found.');
  }
  if (!community.ai_assistant_enabled) {
    throw new Error('The Community AI Assistant is currently disabled for this community.');
  }

  const channel = db.prepare(`SELECT * FROM channels WHERE id = ? AND community_id = ?`).get(params.channelId, params.communityId) as any;
  if (!channel) {
    throw new Error('Authorized channel not found inside this community.');
  }

  const knowledge = db
    .prepare(`SELECT category, title, content FROM community_knowledge WHERE community_id = ? ORDER BY updated_at DESC LIMIT 12`)
    .all(params.communityId) as any[];

  const events = db
    .prepare(`SELECT title, description, event_date, event_time FROM events WHERE community_id = ? ORDER BY event_date ASC LIMIT 8`)
    .all(params.communityId) as any[];

  const recentMessages = db
    .prepare(
      `SELECT m.content, m.created_at, p.display_name as sender_name
       FROM messages m
       JOIN profiles p ON p.user_id = m.sender_id
       WHERE m.scope_type = 'channel' AND m.scope_id = ? AND m.is_deleted = 0 AND m.content != ''
       ORDER BY m.created_at DESC LIMIT 20`
    )
    .all(params.channelId) as any[];

  const contextBlock = [
    `Community Name: ${community.name}`,
    `Description: ${community.description}`,
    `Welcome Message: ${community.welcome_message}`,
    `Community Rules:\n${community.rules}`,
    `Active Channel: #${channel.name} (${channel.topic})`,
    `Knowledge Base Entries:\n${knowledge.map((k) => `- [${k.category}] ${k.title}: ${k.content}`).join('\n') || 'None'}`,
    `Scheduled Events:\n${events.map((e) => `- ${e.title} (${e.event_date} ${e.event_time}): ${e.description}`).join('\n') || 'None'}`,
    `Recent Authorized Channel Messages (oldest to newest):\n${
      recentMessages
        .reverse()
        .map((m) => `${m.sender_name}: ${m.content}`)
        .join('\n') || 'No recent messages.'
    }`,
  ].join('\n\n');

  const taskInstruction =
    params.task === 'summarize'
      ? 'Summarize the recent authorized channel discussion concisely with key highlights.'
      : params.task === 'welcome'
      ? `Write a warm, concise welcome message for ${params.requesterDisplayName} (@${params.requesterUsername}) referencing the community rules and channels.`
      : params.task === 'rules'
      ? 'Explain the community rules clearly and concisely.'
      : params.task === 'poll'
      ? 'Draft a helpful community poll (question + 2-4 concise options) matching the user prompt and explain it briefly.'
      : params.task === 'event'
      ? 'Draft a structured community event proposal (title, description, YYYY-MM-DD date, HH:MM time) matching the user prompt.'
      : 'Answer the community member request accurately using only the provided authorized community context.';

  const ai = getAiClient();
  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `AUTHORIZED COMMUNITY CONTEXT:\n${contextBlock}\n\nTASK: ${taskInstruction}\n\nMEMBER (@${params.requesterUsername}) REQUEST: ${params.prompt}`,
    config: {
      systemInstruction:
        'You are NexusAI, an optional helpful Community Assistant inside AURORA//NEXUS. Only use information from the authorized community context provided. Keep responses concise, practical, clear, and polite. Never reference or fabricate private DMs or external communities.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          reply: { type: Type.STRING },
          pollSuggestion: {
            type: Type.OBJECT,
            nullable: true,
            properties: {
              question: { type: Type.STRING },
              options: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
          },
          eventSuggestion: {
            type: Type.OBJECT,
            nullable: true,
            properties: {
              title: { type: Type.STRING },
              description: { type: Type.STRING },
              eventDate: { type: Type.STRING },
              eventTime: { type: Type.STRING },
            },
          },
        },
        required: ['reply'],
      },
    },
  });

  const text = response.text || '';
  const parsed = JSON.parse(text) as AssistantActionResult;
  if (!parsed.reply) {
    throw new Error('Assistant returned an empty response.');
  }
  return parsed;
}
