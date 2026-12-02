import express from 'express';
import crypto from 'crypto';
import type { Response } from 'express';
import { db } from '../db.ts';
import { requireAuth, type AuthRequest } from '../auth.ts';
import { sanitizeText, isSafeMediaUrl } from '../security.ts';
import type { RealtimeHub } from '../realtime.ts';

const TRIVIA_BANK = [
  { q: 'Which atmospheric gas primarily produces the classic emerald green aurora at ~100 km altitude?', options: ['Nitrogen', 'Atomic Oxygen', 'Neon', 'Argon'], answer: 1 },
  { q: 'What geomagnetic index scales from 0 to 9 to measure aurora activity?', options: ['Beaufort Scale', 'Kp Index', 'Richter Index', 'Kelvin Scale'], answer: 1 },
  { q: 'Which orbital region collects charged solar particles around Earth?', options: ['Troposphere', 'Magnetosphere', 'Lithosphere', 'Hydrosphere'], answer: 1 },
  { q: 'What solar phenomenon drives charged wind particles toward Earth’s polar magnetosphere?', options: ['Coronal Mass Ejections', 'Tidal Friction', 'Jet Streams', 'Tropospheric Shear'], answer: 0 },
];

const WORD_BANK = ['AURORA', 'ZENITH', 'SOLAR', 'ECLIPSE', 'HORIZON', 'NEBULA', 'THUNDER', 'STARLIGHT'];

type ChessColor = 'w' | 'b';
function createInitialChessBoard(): (string | null)[][] {
  return [
    ['bR', 'bN', 'bB', 'bQ', 'bK', 'bB', 'bN', 'bR'],
    ['bP', 'bP', 'bP', 'bP', 'bP', 'bP', 'bP', 'bP'],
    [null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null],
    ['wP', 'wP', 'wP', 'wP', 'wP', 'wP', 'wP', 'wP'],
    ['wR', 'wN', 'wB', 'wQ', 'wK', 'wB', 'wN', 'wR'],
  ];
}

function isInsideBoard(r: number, c: number) {
  return r >= 0 && r < 8 && c >= 0 && c < 8;
}

function canPiecePseudoMove(board: (string | null)[][], fr: number, fc: number, tr: number, tc: number): boolean {
  if (!isInsideBoard(fr, fc) || !isInsideBoard(tr, tc) || (fr === tr && fc === tc)) return false;
  const piece = board[fr][fc];
  if (!piece) return false;
  const color = piece[0] as ChessColor;
  const type = piece[1];
  const target = board[tr][tc];
  if (target && target[0] === color) return false;

  const dr = tr - fr;
  const dc = tc - fc;
  const adr = Math.abs(dr);
  const adc = Math.abs(dc);

  if (type === 'P') {
    const dir = color === 'w' ? -1 : 1;
    const startRow = color === 'w' ? 6 : 1;
    if (dc === 0 && !target) {
      if (dr === dir) return true;
      if (fr === startRow && dr === 2 * dir && !board[fr + dir][fc]) return true;
    }
    if (adc === 1 && dr === dir && target && target[0] !== color) return true;
    return false;
  }
  if (type === 'N') {
    return (adr === 2 && adc === 1) || (adr === 1 && adc === 2);
  }
  if (type === 'K') {
    return adr <= 1 && adc <= 1;
  }
  if (type === 'R' || type === 'B' || type === 'Q') {
    const straight = dr === 0 || dc === 0;
    const diag = adr === adc;
    if (type === 'R' && !straight) return false;
    if (type === 'B' && !diag) return false;
    if (type === 'Q' && !straight && !diag) return false;
    const sr = dr === 0 ? 0 : dr > 0 ? 1 : -1;
    const sc = dc === 0 ? 0 : dc > 0 ? 1 : -1;
    let r = fr + sr;
    let c = fc + sc;
    while (r !== tr || c !== tc) {
      if (board[r][c]) return false;
      r += sr;
      c += sc;
    }
    return true;
  }
  return false;
}

function isKingInCheck(board: (string | null)[][], color: ChessColor): boolean {
  let kr = -1;
  let kc = -1;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      if (board[r][c] === `${color}K`) {
        kr = r;
        kc = c;
        break;
      }
    }
  }
  if (kr === -1) return true;
  const enemy: ChessColor = color === 'w' ? 'b' : 'w';
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (p && p[0] === enemy && canPiecePseudoMove(board, r, c, kr, kc)) {
        return true;
      }
    }
  }
  return false;
}

function applyChessMove(board: (string | null)[][], fr: number, fc: number, tr: number, tc: number): (string | null)[][] {
  const next = board.map((row) => [...row]);
  let piece = next[fr][fc];
  if (piece === 'wP' && tr === 0) piece = 'wQ';
  if (piece === 'bP' && tr === 7) piece = 'bQ';
  next[tr][tc] = piece;
  next[fr][fc] = null;
  return next;
}

function hasLegalMoves(board: (string | null)[][], color: ChessColor): boolean {
  for (let fr = 0; fr < 8; fr++) {
    for (let fc = 0; fc < 8; fc++) {
      const p = board[fr][fc];
      if (!p || p[0] !== color) continue;
      for (let tr = 0; tr < 8; tr++) {
        for (let tc = 0; tc < 8; tc++) {
          if (canPiecePseudoMove(board, fr, fc, tr, tc)) {
            const simulated = applyChessMove(board, fr, fc, tr, tc);
            if (!isKingInCheck(simulated, color)) return true;
          }
        }
      }
    }
  }
  return false;
}

export function createExtrasRouter(hub: RealtimeHub) {
  const router = express.Router();

  // ================= STORIES (24-HOUR EXPIRING) =================
  router.get('/stories', requireAuth, (req: AuthRequest, res: Response) => {
    const now = Date.now();
    const viewerId = req.user!.id;

    // Purge expired stories automatically
    db.prepare(`DELETE FROM stories WHERE expires_at <= ?`).run(now);

    const rows = db
      .prepare(
        `SELECT s.*, u.username, p.display_name, p.avatar_url, p.accent_color, up.story_privacy
         FROM stories s
         JOIN users u ON u.id = s.user_id
         JOIN profiles p ON p.user_id = s.user_id
         JOIN user_preferences up ON up.user_id = s.user_id
         WHERE s.expires_at > ? AND u.status = 'active'
         ORDER BY s.created_at DESC`
      )
      .all(now) as any[];

    const visible = rows.filter((s) => {
      if (s.user_id === viewerId || req.user!.role === 'admin') return true;
      const blocked = db
        .prepare(`SELECT 1 FROM friendships WHERE ((requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)) AND status = 'blocked'`)
        .get(viewerId, s.user_id, s.user_id, viewerId);
      if (blocked) return false;
      if (s.story_privacy === 'friends') {
        const fr = db
          .prepare(`SELECT 1 FROM friendships WHERE ((requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)) AND status = 'accepted'`)
          .get(viewerId, s.user_id, s.user_id, viewerId);
        return Boolean(fr);
      }
      return true;
    });

    const hydrated = visible.map((s) => {
      const viewedByMe = Boolean(db.prepare(`SELECT 1 FROM story_views WHERE story_id = ? AND viewer_id = ?`).get(s.id, viewerId));
      const viewCount = (db.prepare(`SELECT COUNT(*) as c FROM story_views WHERE story_id = ?`).get(s.id) as any).c;
      const viewers =
        s.user_id === viewerId || req.user!.role === 'admin'
          ? db
              .prepare(
                `SELECT sv.viewer_id, sv.viewed_at, u.username, p.display_name, p.avatar_url
                 FROM story_views sv
                 JOIN users u ON u.id = sv.viewer_id
                 JOIN profiles p ON p.user_id = sv.viewer_id
                 WHERE sv.story_id = ? ORDER BY sv.viewed_at DESC`
              )
              .all(s.id)
          : [];
      const reactions = db
        .prepare(
          `SELECT sr.*, u.username, p.display_name
           FROM story_reactions sr
           JOIN users u ON u.id = sr.user_id
           JOIN profiles p ON p.user_id = sr.user_id
           WHERE sr.story_id = ? ORDER BY sr.created_at DESC LIMIT 20`
        )
        .all(s.id);

      return {
        id: s.id,
        userId: s.user_id,
        username: s.username,
        displayName: s.display_name,
        avatarUrl: s.avatar_url,
        accentColor: s.accent_color,
        mediaType: s.media_type,
        mediaUrl: s.media_url,
        textContent: s.text_content,
        bgGradient: s.bg_gradient,
        mentions: JSON.parse(s.mentions_json || '[]'),
        createdAt: s.created_at,
        expiresAt: s.expires_at,
        viewedByMe,
        viewCount,
        viewers,
        reactions,
      };
    });

    res.json({ stories: hydrated });
  });

  router.post('/stories', requireAuth, (req: AuthRequest, res: Response) => {
    const mediaType = ['image', 'video', 'audio', 'text', 'gif'].includes(req.body.mediaType) ? req.body.mediaType : 'text';
    const mediaUrl = sanitizeText(req.body.mediaUrl, 500);
    const textContent = sanitizeText(req.body.textContent, 500);
    const bgGradient = sanitizeText(req.body.bgGradient || 'from-slate-950 via-emerald-950 to-indigo-950', 100);

    if (!isSafeMediaUrl(mediaUrl)) return res.status(400).json({ error: 'Invalid story media URL.' });
    if (mediaType !== 'text' && !mediaUrl) return res.status(400).json({ error: 'Media URL required for this story type.' });
    if (mediaType === 'text' && !textContent) return res.status(400).json({ error: 'Story text cannot be empty.' });

    const mentions = Array.from(new Set([...textContent.matchAll(/@([a-zA-Z0-9_.-]{2,32})/g)].map((m) => m[1])));
    const now = Date.now();
    const id = `story-${crypto.randomUUID()}`;
    db.prepare(
      `INSERT INTO stories (id, user_id, media_type, media_url, text_content, bg_gradient, mentions_json, created_at, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(id, req.user!.id, mediaType, mediaUrl, textContent, bgGradient, JSON.stringify(mentions), now, now + 86400000);

    const prof = db.prepare(`SELECT display_name FROM profiles WHERE user_id = ?`).get(req.user!.id) as any;
    for (const uname of mentions) {
      const target = db.prepare(`SELECT id FROM users WHERE username = ? AND is_bot = 0`).get(uname) as any;
      if (target && target.id !== req.user!.id) {
        const nid = `notif-${crypto.randomUUID()}`;
        db.prepare(`INSERT INTO notifications (id, user_id, type, title, body, link_scope_type, link_scope_id, actor_id, is_read, created_at) VALUES (?, ?, 'story_mention', 'Mentioned in a Story', ?, 'story', ?, ?, 0, ?)`)
          .run(nid, target.id, `${prof?.display_name || req.user!.username} mentioned you in their 24h story.`, id, req.user!.id, now);
        hub.sendToUser(target.id, { type: 'notification:new', id: nid });
      }
    }

    hub.broadcastAll({ type: 'stories:refresh' });
    hub.pushAdminMetrics();
    res.status(201).json({ id });
  });

  router.post('/stories/:id/view', requireAuth, (req: AuthRequest, res: Response) => {
    const story = db.prepare(`SELECT id FROM stories WHERE id = ? AND expires_at > ?`).get(req.params.id, Date.now());
    if (!story) return res.status(404).json({ error: 'Story expired or not found.' });
    db.prepare(`INSERT OR IGNORE INTO story_views (story_id, viewer_id, viewed_at) VALUES (?, ?, ?)`)
      .run(req.params.id, req.user!.id, Date.now());
    res.json({ ok: true });
  });

  router.post('/stories/:id/react', requireAuth, (req: AuthRequest, res: Response) => {
    const story = db.prepare(`SELECT id, user_id FROM stories WHERE id = ? AND expires_at > ?`).get(req.params.id, Date.now()) as any;
    if (!story) return res.status(404).json({ error: 'Story expired or not found.' });

    const emoji = sanitizeText(req.body.emoji, 16);
    const replyText = sanitizeText(req.body.replyText, 280);
    if (!emoji && !replyText) return res.status(400).json({ error: 'Reaction or reply required.' });

    const now = Date.now();
    db.prepare(`INSERT INTO story_reactions (id, story_id, user_id, emoji, reply_text, created_at) VALUES (?, ?, ?, ?, ?, ?)`)
      .run(`sr-${crypto.randomUUID()}`, story.id, req.user!.id, emoji, replyText, now);

    if (story.user_id !== req.user!.id) {
      const prof = db.prepare(`SELECT display_name FROM profiles WHERE user_id = ?`).get(req.user!.id) as any;
      const nid = `notif-${crypto.randomUUID()}`;
      const body = replyText ? `${prof?.display_name} replied to your story: "${replyText}"` : `${prof?.display_name} reacted ${emoji} to your story.`;
      db.prepare(`INSERT INTO notifications (id, user_id, type, title, body, link_scope_type, link_scope_id, actor_id, is_read, created_at) VALUES (?, ?, 'story_reply', 'Story Interaction', ?, 'story', ?, ?, 0, ?)`)
        .run(nid, story.user_id, body, story.id, req.user!.id, now);
      hub.sendToUser(story.user_id, { type: 'notification:new', id: nid });
    }
    hub.broadcastAll({ type: 'stories:refresh' });
    res.json({ ok: true });
  });

  router.delete('/stories/:id', requireAuth, (req: AuthRequest, res: Response) => {
    const story = db.prepare(`SELECT user_id FROM stories WHERE id = ?`).get(req.params.id) as any;
    if (!story) return res.status(404).json({ error: 'Story not found.' });
    if (story.user_id !== req.user!.id && req.user!.role !== 'admin') {
      return res.status(403).json({ error: 'You can only delete your own stories.' });
    }
    db.prepare(`DELETE FROM stories WHERE id = ?`).run(req.params.id);
    hub.broadcastAll({ type: 'stories:refresh' });
    hub.pushAdminMetrics();
    res.json({ ok: true });
  });

  // ================= WEBRTC CALLS =================
  router.get('/calls/history', requireAuth, (req: AuthRequest, res: Response) => {
    const rows = db
      .prepare(
        `SELECT c.*, cp.joined_at, cp.left_at
         FROM calls c
         JOIN call_participants cp ON cp.call_id = c.id
         WHERE cp.user_id = ?
         ORDER BY c.started_at DESC LIMIT 25`
      )
      .all(req.user!.id);
    res.json({ history: rows });
  });

  router.get('/calls/active', requireAuth, (req: AuthRequest, res: Response) => {
    const scopeType = sanitizeText(req.query.scopeType, 16);
    const scopeId = sanitizeText(req.query.scopeId, 100);
    const call = db.prepare(`SELECT * FROM calls WHERE scope_type = ? AND scope_id = ? AND status = 'active' ORDER BY started_at DESC LIMIT 1`).get(scopeType, scopeId) as any;
    if (!call) return res.json({ call: null });
    const participants = db
      .prepare(
        `SELECT cp.*, u.username, p.display_name, p.avatar_url
         FROM call_participants cp
         JOIN users u ON u.id = cp.user_id
         JOIN profiles p ON p.user_id = cp.user_id
         WHERE cp.call_id = ? AND cp.left_at IS NULL`
      )
      .all(call.id);
    res.json({ call: { ...call, participants } });
  });

  router.post('/calls/start', requireAuth, (req: AuthRequest, res: Response) => {
    const me = req.user!.id;
    const scopeType = ['dm', 'group', 'channel'].includes(req.body.scopeType) ? req.body.scopeType : 'dm';
    const scopeId = sanitizeText(req.body.scopeId, 100);
    const callType = req.body.callType === 'video' ? 'video' : 'voice';

    // Check if an active call already exists in this room
    let existing = db.prepare(`SELECT * FROM calls WHERE scope_type = ? AND scope_id = ? AND status = 'active'`).get(scopeType, scopeId) as any;
    const now = Date.now();

    if (!existing) {
      const callId = `call-${crypto.randomUUID()}`;
      db.prepare(`INSERT INTO calls (id, scope_type, scope_id, caller_id, call_type, status, started_at) VALUES (?, ?, ?, ?, ?, 'active', ?)`)
        .run(callId, scopeType, scopeId, me, callType, now);
      existing = db.prepare(`SELECT * FROM calls WHERE id = ?`).get(callId);

      // Notify recipients in DM / Group / Channel
      const callerProf = db.prepare(`SELECT display_name, avatar_url FROM profiles WHERE user_id = ?`).get(me) as any;
      const callerName = callerProf?.display_name || req.user!.username;
      let targetUserIds: string[] = [];

      if (scopeType === 'dm') {
        const dm = db.prepare(`SELECT user1_id, user2_id FROM direct_messages WHERE id = ?`).get(scopeId) as any;
        if (dm) targetUserIds = [dm.user1_id, dm.user2_id].filter((id) => id !== me);
      } else if (scopeType === 'group') {
        targetUserIds = (db.prepare(`SELECT user_id FROM group_members WHERE group_id = ?`).all(scopeId) as any[])
          .map((r) => r.user_id)
          .filter((id) => id !== me);
      } else if (scopeType === 'channel') {
        const ch = db.prepare(`SELECT community_id, name FROM channels WHERE id = ?`).get(scopeId) as any;
        if (ch) {
          targetUserIds = (db.prepare(`SELECT user_id FROM community_members WHERE community_id = ?`).all(ch.community_id) as any[])
            .map((r) => r.user_id)
            .filter((id) => id !== me);
        }
      }

      for (const uid of targetUserIds) {
        const prefs = db.prepare(`SELECT call_privacy FROM user_preferences WHERE user_id = ?`).get(uid) as any;
        if (prefs?.call_privacy === 'none') continue;
        const nid = `notif-${crypto.randomUUID()}`;
        db.prepare(`INSERT INTO notifications (id, user_id, type, title, body, link_scope_type, link_scope_id, actor_id, is_read, created_at) VALUES (?, ?, 'call', ?, ?, ?, ?, ?, 0, ?)`)
          .run(nid, uid, `Incoming ${callType} call`, `${callerName} started a ${callType} call`, scopeType, scopeId, me, now);
        hub.sendToUser(uid, {
          type: 'call:incoming',
          call: existing,
          callerName,
          callerAvatar: callerProf?.avatar_url || '',
        });
        hub.sendToUser(uid, { type: 'notification:new', id: nid, sound: 'call' });
      }
    }

    db.prepare(`INSERT OR REPLACE INTO call_participants (call_id, user_id, muted, video_on, screen_sharing, joined_at, left_at) VALUES (?, ?, 0, ?, 0, ?, NULL)`)
      .run(existing.id, me, callType === 'video' ? 1 : 0, now);

    const participants = db
      .prepare(
        `SELECT cp.*, u.username, p.display_name, p.avatar_url
         FROM call_participants cp
         JOIN users u ON u.id = cp.user_id
         JOIN profiles p ON p.user_id = cp.user_id
         WHERE cp.call_id = ? AND cp.left_at IS NULL`
      )
      .all(existing.id);

    hub.broadcastToScope(`call:${existing.id}`, { type: 'call:participants', callId: existing.id, participants });
    hub.pushAdminMetrics();
    res.json({ call: { ...existing, participants } });
  });

  router.post('/calls/:id/leave', requireAuth, (req: AuthRequest, res: Response) => {
    const callId = req.params.id;
    const now = Date.now();
    db.prepare(`UPDATE call_participants SET left_at = ? WHERE call_id = ? AND user_id = ?`).run(now, callId, req.user!.id);

    const remaining = db
      .prepare(
        `SELECT cp.*, u.username, p.display_name, p.avatar_url
         FROM call_participants cp
         JOIN users u ON u.id = cp.user_id
         JOIN profiles p ON p.user_id = cp.user_id
         WHERE cp.call_id = ? AND cp.left_at IS NULL`
      )
      .all(callId);

    if (remaining.length === 0) {
      db.prepare(`UPDATE calls SET status = 'ended', ended_at = ? WHERE id = ?`).run(now, callId);
    }

    hub.broadcastToScope(`call:${callId}`, { type: 'call:participants', callId, participants: remaining, leftUserId: req.user!.id });
    hub.pushAdminMetrics();
    res.json({ ok: true });
  });

  // ================= COMMUNITY EVENTS =================
  router.get('/communities/:id/events', requireAuth, (req: AuthRequest, res: Response) => {
    const events = db
      .prepare(
        `SELECT e.*, p.display_name as organizer_name, ch.name as linked_channel_name
         FROM events e
         JOIN profiles p ON p.user_id = e.organizer_id
         LEFT JOIN channels ch ON ch.id = e.linked_channel_id
         WHERE e.community_id = ? ORDER BY e.event_date ASC, e.event_time ASC`
      )
      .all(req.params.id) as any[];

    const hydrated = events.map((e) => {
      const attendees = db
        .prepare(`SELECT ea.user_id, u.username, p.display_name, p.avatar_url FROM event_attendees ea JOIN users u ON u.id = ea.user_id JOIN profiles p ON p.user_id = ea.user_id WHERE ea.event_id = ?`)
        .all(e.id);
      return { ...e, attendees, joinedByMe: attendees.some((a: any) => a.user_id === req.user!.id) };
    });

    res.json({ events: hydrated });
  });

  router.post('/communities/:id/events', requireAuth, (req: AuthRequest, res: Response) => {
    const commId = req.params.id;
    const isMem = db.prepare(`SELECT 1 FROM community_members WHERE community_id = ? AND user_id = ?`).get(commId, req.user!.id);
    if (!isMem) return res.status(403).json({ error: 'Community membership required.' });

    const title = sanitizeText(req.body.title, 100);
    const description = sanitizeText(req.body.description, 500);
    const eventDate = sanitizeText(req.body.eventDate, 20);
    const eventTime = sanitizeText(req.body.eventTime, 16);
    const linkedChannelId = req.body.linkedChannelId ? sanitizeText(req.body.linkedChannelId, 100) : null;
    if (!title || !eventDate || !eventTime) return res.status(400).json({ error: 'Title, date, and time are required.' });

    const id = `evt-${crypto.randomUUID()}`;
    const now = Date.now();
    db.prepare(`INSERT INTO events (id, community_id, organizer_id, title, description, event_date, event_time, linked_channel_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(id, commId, req.user!.id, title, description, eventDate, eventTime, linkedChannelId, now);
    db.prepare(`INSERT INTO event_attendees (event_id, user_id, status, joined_at) VALUES (?, ?, 'going', ?)`).run(id, req.user!.id, now);
    db.prepare(`INSERT OR IGNORE INTO community_achievements (id, community_id, key, title, description, icon, unlocked_at) VALUES (?, ?, 'first_event', 'First Gathering', 'Scheduled a community event', '🎙️', ?)`)
      .run(`ach-${crypto.randomUUID()}`, commId, now);

    hub.broadcastToScope(`community:${commId}`, { type: 'community:events_refresh', communityId: commId });
    res.status(201).json({ id });
  });

  router.post('/events/:id/rsvp', requireAuth, (req: AuthRequest, res: Response) => {
    const evt = db.prepare(`SELECT community_id FROM events WHERE id = ?`).get(req.params.id) as any;
    if (!evt) return res.status(404).json({ error: 'Event not found.' });
    const isMem = db.prepare(`SELECT 1 FROM community_members WHERE community_id = ? AND user_id = ?`).get(evt.community_id, req.user!.id);
    if (!isMem) return res.status(403).json({ error: 'Community membership required.' });
    const existing = db.prepare(`SELECT 1 FROM event_attendees WHERE event_id = ? AND user_id = ?`).get(req.params.id, req.user!.id);
    if (existing) {
      db.prepare(`DELETE FROM event_attendees WHERE event_id = ? AND user_id = ?`).run(req.params.id, req.user!.id);
    } else {
      db.prepare(`INSERT INTO event_attendees (event_id, user_id, status, joined_at) VALUES (?, ?, 'going', ?)`).run(req.params.id, req.user!.id, Date.now());
    }
    hub.broadcastToScope(`community:${evt.community_id}`, { type: 'community:events_refresh', communityId: evt.community_id });
    res.json({ ok: true });
  });

  // ================= COMMUNITY KNOWLEDGE & ACHIEVEMENTS =================
  router.get('/communities/:id/knowledge', requireAuth, (req: AuthRequest, res: Response) => {
    const entries = db
      .prepare(`SELECT k.*, p.display_name as author_name FROM community_knowledge k JOIN profiles p ON p.user_id = k.author_id WHERE k.community_id = ? ORDER BY k.updated_at DESC`)
      .all(req.params.id);
    const achievements = db.prepare(`SELECT * FROM community_achievements WHERE community_id = ? ORDER BY unlocked_at ASC`).all(req.params.id);
    res.json({ entries, achievements });
  });

  router.post('/communities/:id/knowledge', requireAuth, (req: AuthRequest, res: Response) => {
    const commId = req.params.id;
    const comm = db.prepare(`SELECT owner_id FROM communities WHERE id = ?`).get(commId) as any;
    const mem = db.prepare(`SELECT is_moderator FROM community_members WHERE community_id = ? AND user_id = ?`).get(commId, req.user!.id) as any;
    if (!comm || (comm.owner_id !== req.user!.id && !mem?.is_moderator && req.user!.role !== 'admin')) {
      return res.status(403).json({ error: 'Moderator permissions required to add knowledge entries.' });
    }

    const category = sanitizeText(req.body.category || 'Guide', 32);
    const title = sanitizeText(req.body.title, 120);
    const content = sanitizeText(req.body.content, 3000);
    const linkUrl = sanitizeText(req.body.linkUrl, 400);
    if (!title || !content) return res.status(400).json({ error: 'Title and content required.' });

    const id = `know-${crypto.randomUUID()}`;
    db.prepare(`INSERT INTO community_knowledge (id, community_id, author_id, category, title, content, link_url, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(id, commId, req.user!.id, category, title, content, linkUrl, Date.now());
    hub.broadcastToScope(`community:${commId}`, { type: 'community:knowledge_refresh', communityId: commId });
    res.status(201).json({ id });
  });

  router.delete('/knowledge/:id', requireAuth, (req: AuthRequest, res: Response) => {
    const entry = db.prepare(`SELECT community_id FROM community_knowledge WHERE id = ?`).get(req.params.id) as any;
    if (!entry) return res.status(404).json({ error: 'Entry not found.' });
    const comm = db.prepare(`SELECT owner_id FROM communities WHERE id = ?`).get(entry.community_id) as any;
    const mem = db.prepare(`SELECT is_moderator FROM community_members WHERE community_id = ? AND user_id = ?`).get(entry.community_id, req.user!.id) as any;
    if (comm.owner_id !== req.user!.id && !mem?.is_moderator && req.user!.role !== 'admin') {
      return res.status(403).json({ error: 'Moderator permissions required.' });
    }
    db.prepare(`DELETE FROM community_knowledge WHERE id = ?`).run(req.params.id);
    res.json({ ok: true });
  });

  // ================= COMMUNITY MINI-GAMES =================
  router.get('/communities/:id/games', requireAuth, (req: AuthRequest, res: Response) => {
    const commId = req.params.id;
    const games = db.prepare(`SELECT * FROM community_games WHERE community_id = ? ORDER BY updated_at DESC LIMIT 10`).all(commId) as any[];
    const leaderboard = db
      .prepare(
        `SELECT gs.*, u.username, p.display_name, p.avatar_url
         FROM game_scores gs
         JOIN users u ON u.id = gs.user_id
         JOIN profiles p ON p.user_id = gs.user_id
         WHERE gs.community_id = ? ORDER BY gs.points DESC LIMIT 15`
      )
      .all(commId);
    res.json({
      games: games.map((g) => ({ ...g, state: JSON.parse(g.state_json) })),
      leaderboard,
    });
  });

  router.post('/communities/:id/games/start', requireAuth, (req: AuthRequest, res: Response) => {
    const commId = req.params.id;
    const isMem = db.prepare(`SELECT 1 FROM community_members WHERE community_id = ? AND user_id = ?`).get(commId, req.user!.id);
    if (!isMem) return res.status(403).json({ error: 'Community membership required.' });
    const gameType = ['tic_tac_toe', 'connect_four', 'trivia', 'word_guess', 'chess'].includes(req.body.gameType)
      ? req.body.gameType
      : 'tic_tac_toe';
    const now = Date.now();
    let initialState: any = {};

    if (gameType === 'tic_tac_toe') {
      initialState = { board: Array(9).fill(null), turn: 'X', players: { X: req.user!.id, O: null }, winnerSymbol: null };
    } else if (gameType === 'connect_four') {
      initialState = { grid: Array.from({ length: 6 }, () => Array(7).fill(null)), turn: 'R', players: { R: req.user!.id, Y: null }, winnerSymbol: null };
    } else if (gameType === 'chess') {
      initialState = {
        board: createInitialChessBoard(),
        turn: 'w',
        players: { w: req.user!.id, b: null },
        winnerColor: null,
        inCheck: null,
        lastMove: null,
        moveHistory: [],
        captured: { w: [], b: [] },
      };
    } else if (gameType === 'trivia') {
      const q = TRIVIA_BANK[Math.floor(Math.random() * TRIVIA_BANK.length)];
      initialState = { question: q.q, options: q.options, answerIndex: q.answer, answeredBy: {} };
    } else {
      const word = WORD_BANK[Math.floor(Math.random() * WORD_BANK.length)];
      initialState = { word, guessed: [], wrongCount: 0, maxWrong: 6, solvedBy: null };
    }

    const id = `game-${crypto.randomUUID()}`;
    db.prepare(`INSERT INTO community_games (id, community_id, channel_id, game_type, state_json, status, updated_at) VALUES (?, ?, ?, ?, ?, 'active', ?)`)
      .run(id, commId, 'community', gameType, JSON.stringify(initialState), now);

    hub.broadcastToScope(`community:${commId}`, { type: 'community:games_refresh', communityId: commId });
    res.status(201).json({ id, state: initialState });
  });

  router.post('/games/:id/move', requireAuth, (req: AuthRequest, res: Response) => {
    const game = db.prepare(`SELECT * FROM community_games WHERE id = ?`).get(req.params.id) as any;
    if (!game) return res.status(404).json({ error: 'Game session not found.' });
    if (game.status !== 'active') return res.status(400).json({ error: 'Game already finished.' });

    const state = JSON.parse(game.state_json);
    const uid = req.user!.id;
    let winnerId: string | null = null;
    let status = 'active';

    if (game.game_type === 'tic_tac_toe') {
      const idx = Number(req.body.index);
      if (!Number.isInteger(idx) || idx < 0 || idx > 8 || state.board[idx] !== null) {
        return res.status(400).json({ error: 'Invalid board cell.' });
      }
      if (!state.players.O && state.players.X !== uid) state.players.O = uid;
      const sym = state.turn;
      if (state.players[sym] && state.players[sym] !== uid) {
        return res.status(403).json({ error: 'Wait for your turn.' });
      }
      state.board[idx] = sym;
      const lines = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
      for (const [a, b, c] of lines) {
        if (state.board[a] && state.board[a] === state.board[b] && state.board[a] === state.board[c]) {
          state.winnerSymbol = sym;
          winnerId = uid;
          status = 'finished';
        }
      }
      if (status === 'active' && state.board.every((x: any) => x !== null)) status = 'draw';
      state.turn = sym === 'X' ? 'O' : 'X';
    } else if (game.game_type === 'connect_four') {
      const col = Number(req.body.col);
      if (!Number.isInteger(col) || col < 0 || col > 6) return res.status(400).json({ error: 'Invalid column.' });
      if (!state.players.Y && state.players.R !== uid) state.players.Y = uid;
      const sym = state.turn;
      if (state.players[sym] && state.players[sym] !== uid) {
        return res.status(403).json({ error: 'Wait for your turn.' });
      }
      let placedRow = -1;
      for (let r = 5; r >= 0; r--) {
        if (state.grid[r][col] === null) {
          state.grid[r][col] = sym;
          placedRow = r;
          break;
        }
      }
      if (placedRow === -1) return res.status(400).json({ error: 'Column is full.' });
      const dirs = [[0,1],[1,0],[1,1],[1,-1]];
      for (const [dr, dc] of dirs) {
        let count = 1;
        for (const s of [-1, 1]) {
          let r = placedRow + dr * s;
          let c = col + dc * s;
          while (r >= 0 && r < 6 && c >= 0 && c < 7 && state.grid[r][c] === sym) {
            count++; r += dr * s; c += dc * s;
          }
        }
        if (count >= 4) {
          state.winnerSymbol = sym;
          winnerId = uid;
          status = 'finished';
          break;
        }
      }
      state.turn = sym === 'R' ? 'Y' : 'R';
    } else if (game.game_type === 'chess') {
      if (req.body.resign) {
        const resignColor = state.players.w === uid ? 'w' : state.players.b === uid ? 'b' : null;
        if (!resignColor) return res.status(403).json({ error: 'You are not a player in this match.' });
        const winColor = resignColor === 'w' ? 'b' : 'w';
        state.winnerColor = winColor;
        winnerId = state.players[winColor] || null;
        status = 'finished';
      } else {
        const fromRow = Number(req.body.fromRow);
        const fromCol = Number(req.body.fromCol);
        const toRow = Number(req.body.toRow);
        const toCol = Number(req.body.toCol);

        const color = state.turn as ChessColor;
        if (!state.players.b && state.players.w !== uid && color === 'b') {
          state.players.b = uid;
        }
        if (state.players[color] && state.players[color] !== uid) {
          return res.status(403).json({ error: 'Wait for your turn.' });
        }

        const board = state.board as (string | null)[][];
        if (!isInsideBoard(fromRow, fromCol) || !isInsideBoard(toRow, toCol)) {
          return res.status(400).json({ error: 'Coordinates out of bounds.' });
        }
        const piece = board[fromRow][fromCol];
        if (!piece || piece[0] !== color) {
          return res.status(400).json({ error: 'Select one of your active pieces.' });
        }
        if (!canPiecePseudoMove(board, fromRow, fromCol, toRow, toCol)) {
          return res.status(400).json({ error: 'Illegal chess move for that piece.' });
        }
        const capturedPiece = board[toRow][toCol];
        const nextBoard = applyChessMove(board, fromRow, fromCol, toRow, toCol);
        if (isKingInCheck(nextBoard, color)) {
          return res.status(400).json({ error: 'Move leaves your king in check.' });
        }

        if (capturedPiece) {
          state.captured = state.captured || { w: [], b: [] };
          state.captured[color].push(capturedPiece);
        }

        const files = 'abcdefgh';
        const notation = `${piece[1] === 'P' ? '' : piece[1]}${files[fromCol]}${8 - fromRow}-${files[toCol]}${8 - toRow}`;
        state.board = nextBoard;
        state.lastMove = { fromRow, fromCol, toRow, toCol };
        state.moveHistory = [...(state.moveHistory || []), notation].slice(-40);

        const nextTurn: ChessColor = color === 'w' ? 'b' : 'w';
        const opponentInCheck = isKingInCheck(nextBoard, nextTurn);
        const opponentHasMoves = hasLegalMoves(nextBoard, nextTurn);

        state.inCheck = opponentInCheck ? nextTurn : null;
        if (!opponentHasMoves) {
          if (opponentInCheck) {
            state.winnerColor = color;
            winnerId = uid;
            status = 'finished';
          } else {
            status = 'draw';
          }
        }
        state.turn = nextTurn;
      }
    } else if (game.game_type === 'trivia') {
      const choice = Number(req.body.choice);
      state.answeredBy[uid] = choice;
      if (choice === state.answerIndex) {
        winnerId = uid;
        status = 'finished';
      }
    } else if (game.game_type === 'word_guess') {
      const letter = sanitizeText(req.body.letter, 1).toUpperCase();
      if (!/^[A-Z]$/.test(letter)) return res.status(400).json({ error: 'Enter a single A-Z letter.' });
      if (!state.guessed.includes(letter)) {
        state.guessed.push(letter);
        if (!state.word.includes(letter)) state.wrongCount += 1;
      }
      const allRevealed = state.word.split('').every((ch: string) => state.guessed.includes(ch));
      if (allRevealed) {
        state.solvedBy = uid;
        winnerId = uid;
        status = 'finished';
      } else if (state.wrongCount >= state.maxWrong) {
        status = 'lost';
      }
    }

    if (winnerId) {
      db.prepare(`
        INSERT INTO game_scores (community_id, user_id, game_type, wins, points)
        VALUES (?, ?, ?, 1, 25)
        ON CONFLICT(community_id, user_id, game_type) DO UPDATE SET wins = wins + 1, points = points + 25
      `).run(game.community_id, winnerId, game.game_type);
    }

    db.prepare(`UPDATE community_games SET state_json = ?, status = ?, winner_id = ?, updated_at = ? WHERE id = ?`)
      .run(JSON.stringify(state), status, winnerId, Date.now(), game.id);

    hub.broadcastToScope(`community:${game.community_id}`, { type: 'community:games_refresh', communityId: game.community_id });
    res.json({ state, status, winnerId });
  });

  return router;
}
