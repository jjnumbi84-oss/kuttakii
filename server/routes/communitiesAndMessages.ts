import express from 'express';
import crypto from 'crypto';
import type { Response } from 'express';
import { db } from '../db.ts';
import { requireAuth, type AuthRequest } from '../auth.ts';
import { sanitizeText, validateColor, isSafeMediaUrl, rateLimit } from '../security.ts';
import { runCommunityAssistant } from '../ai.ts';
import type { RealtimeHub } from '../realtime.ts';

function canAccessScope(userId: string, scopeType: string, scopeId: string, isAdmin = false): { allowed: boolean; communityId?: string } {
  if (scopeType === 'channel') {
    const ch = db.prepare(`SELECT community_id FROM channels WHERE id = ?`).get(scopeId) as any;
    if (!ch) return { allowed: false };
    const mem = db.prepare(`SELECT 1 FROM community_members WHERE community_id = ? AND user_id = ?`).get(ch.community_id, userId);
    return { allowed: Boolean(mem), communityId: ch.community_id };
  }
  if (scopeType === 'dm') {
    const dm = db.prepare(`SELECT user1_id, user2_id FROM direct_messages WHERE id = ?`).get(scopeId) as any;
    return { allowed: Boolean(dm && (dm.user1_id === userId || dm.user2_id === userId)) };
  }
  if (scopeType === 'group') {
    const gm = db.prepare(`SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?`).get(scopeId, userId);
    return { allowed: Boolean(gm || isAdmin) };
  }
  return { allowed: false };
}

export function hydrateMessages(
  rows: any[],
  communityId?: string,
  viewerId?: string,
  opts?: { includeDeletedForAdmin?: boolean }
) {
  if (rows.length === 0) return [];
  const includeDeletedForAdmin = Boolean(opts?.includeDeletedForAdmin);
  const messageIds = rows.map((r) => r.id);
  const placeholders = messageIds.map(() => '?').join(',');

  const reactions = db
    .prepare(`SELECT message_id, user_id, emoji FROM message_reactions WHERE message_id IN (${placeholders})`)
    .all(...messageIds) as any[];
  const attachments = db
    .prepare(`SELECT * FROM message_attachments WHERE message_id IN (${placeholders})`)
    .all(...messageIds) as any[];

  const sample = rows[0];
  const scopeReads = db
    .prepare(`SELECT user_id, last_read_at FROM message_reads WHERE scope_type = ? AND scope_id = ?`)
    .all(sample.scope_type, sample.scope_id) as any[];

  return rows.map((m) => {
    const sender = db
      .prepare(`SELECT u.id, u.username, u.is_bot, p.display_name, p.avatar_url, p.accent_color FROM users u JOIN profiles p ON p.user_id = u.id WHERE u.id = ?`)
      .get(m.sender_id) as any;

    let commIdentity: any = null;
    if (communityId) {
      commIdentity = db
        .prepare(`SELECT nickname, avatar_url FROM community_members WHERE community_id = ? AND user_id = ?`)
        .get(communityId, m.sender_id);
    }

    let replyTo: any = null;
    if (m.reply_to_id) {
      const r = db
        .prepare(`SELECT m.id, m.content, m.is_deleted, p.display_name FROM messages m JOIN profiles p ON p.user_id = m.sender_id WHERE m.id = ?`)
        .get(m.reply_to_id) as any;
      if (r) {
        replyTo = {
          id: r.id,
          senderName: r.display_name,
          content: r.is_deleted && !includeDeletedForAdmin ? 'Message removed' : r.content.slice(0, 120),
        };
      }
    }

    let poll: any = null;
    if (m.poll_id) {
      const p = db.prepare(`SELECT * FROM polls WHERE id = ?`).get(m.poll_id) as any;
      if (p) {
        const options = JSON.parse(p.options_json) as string[];
        const votes = db.prepare(`SELECT option_index, user_id FROM poll_votes WHERE poll_id = ?`).all(p.id) as any[];
        poll = {
          id: p.id,
          question: p.question,
          allowMultiple: Boolean(p.allow_multiple),
          isAnonymous: Boolean(p.is_anonymous),
          isClosed: Boolean(p.is_closed),
          creatorId: p.creator_id,
          options: options.map((label, idx) => {
            const optionVotes = votes.filter((v) => v.option_index === idx);
            return {
              label,
              count: optionVotes.length,
              votedByMe: viewerId ? optionVotes.some((v) => v.user_id === viewerId) : false,
            };
          }),
          totalVotes: votes.length,
        };
      }
    }

    const msgReactions = reactions.filter((r) => r.message_id === m.id);
    const groupedReactions: Record<string, { emoji: string; count: number; byMe: boolean }> = {};
    for (const r of msgReactions) {
      if (!groupedReactions[r.emoji]) {
        groupedReactions[r.emoji] = { emoji: r.emoji, count: 0, byMe: false };
      }
      groupedReactions[r.emoji].count += 1;
      if (viewerId && r.user_id === viewerId) groupedReactions[r.emoji].byMe = true;
    }

    const isRead = scopeReads.some((sr) => sr.user_id !== m.sender_id && sr.last_read_at >= m.created_at);
    const exposeContent = !m.is_deleted || includeDeletedForAdmin;

    return {
      id: m.id,
      scopeType: m.scope_type,
      scopeId: m.scope_id,
      content: exposeContent ? m.content : '',
      gifUrl: exposeContent ? m.gif_url : '',
      effectTrigger: m.effect_trigger,
      mentions: JSON.parse(m.mentions_json || '[]'),
      isEdited: Boolean(m.is_edited),
      isDeleted: Boolean(m.is_deleted),
      deletedAt: m.deleted_at || null,
      isRead,
      createdAt: m.created_at,
      updatedAt: m.updated_at,
      sender: sender
        ? {
            id: sender.id,
            username: sender.username,
            isBot: Boolean(sender.is_bot),
            displayName: commIdentity?.nickname || sender.display_name,
            globalDisplayName: sender.display_name,
            avatarUrl: commIdentity?.avatar_url || sender.avatar_url,
            accentColor: sender.accent_color,
          }
        : null,
      replyTo,
      poll,
      attachments: exposeContent ? attachments.filter((a) => a.message_id === m.id) : [],
      reactions: Object.values(groupedReactions),
    };
  });
}

export function createCommunitiesAndMessagesRouter(hub: RealtimeHub) {
  const router = express.Router();

  // List communities user belongs to + discoverable public communities
  router.get('/communities', requireAuth, (req: AuthRequest, res: Response) => {
    const userId = req.user!.id;
    const myCommunities = db
      .prepare(
        `SELECT c.*, cm.nickname as my_nickname, cm.avatar_url as my_avatar_url, cm.is_moderator as my_is_moderator
         FROM communities c
         JOIN community_members cm ON cm.community_id = c.id
         WHERE cm.user_id = ?
         ORDER BY c.created_at ASC`
      )
      .all(userId) as any[];

    const hydrated = myCommunities.map((c) => {
      const channels = db.prepare(`SELECT * FROM channels WHERE community_id = ? ORDER BY position ASC, created_at ASC`).all(c.id);
      const memberCount = (db.prepare(`SELECT COUNT(*) as cnt FROM community_members WHERE community_id = ?`).get(c.id) as any).cnt;
      return {
        ...c,
        customEmojis: JSON.parse(c.custom_emojis_json || '[]'),
        customStickers: JSON.parse(c.custom_stickers_json || '[]'),
        triggerEffects: JSON.parse(c.trigger_effects_json || '{}'),
        channels,
        memberCount,
      };
    });

    const discover = db
      .prepare(
        `SELECT c.id, c.name, c.description, c.icon_url, c.banner_url, c.accent_color, c.invite_code,
                (SELECT COUNT(*) FROM community_members cm WHERE cm.community_id = c.id) as memberCount
         FROM communities c
         WHERE NOT EXISTS (SELECT 1 FROM community_members cm WHERE cm.community_id = c.id AND cm.user_id = ?)
         ORDER BY c.created_at DESC LIMIT 20`
      )
      .all(userId);

    res.json({ communities: hydrated, discover });
  });

  // Create Community (every user can create, no tiers!)
  router.post('/communities', requireAuth, (req: AuthRequest, res: Response) => {
    const userId = req.user!.id;
    const name = sanitizeText(req.body.name, 60);
    if (name.length < 2) return res.status(400).json({ error: 'Community name must be at least 2 characters.' });

    const description = sanitizeText(req.body.description, 400);
    const iconUrl = sanitizeText(req.body.iconUrl || '/src/assets/images/avatar_architect.jpg', 500);
    const bannerUrl = sanitizeText(req.body.bannerUrl || '/src/assets/images/community_observatory.jpg', 500);
    const accentColor = validateColor(req.body.accentColor, '#34d399');
    const rules = sanitizeText(req.body.rules || 'Be respectful and keep the night calm.', 2000);
    const aiAssistantEnabled = req.body.aiAssistantEnabled ? 1 : 0;
    const customCode = sanitizeText(req.body.inviteCode || '', 24).toUpperCase().replace(/[^A-Z0-9-]/g, '');
    const inviteCode = customCode.length >= 3 ? customCode : `AUR-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    const clash = db.prepare(`SELECT id FROM communities WHERE invite_code = ?`).get(inviteCode);
    if (clash) return res.status(409).json({ error: 'Invite code already in use.' });

    const now = Date.now();
    const commId = `comm-${crypto.randomUUID()}`;
    const ownerRoleId = `role-owner-${commId}`;
    const memberRoleId = `role-member-${commId}`;

    const tx = db.transaction(() => {
      db.prepare(`
        INSERT INTO communities (id, owner_id, name, description, icon_url, banner_url, accent_color, rules, invite_code, ai_assistant_enabled, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(commId, userId, name, description, iconUrl, bannerUrl, accentColor, rules, inviteCode, aiAssistantEnabled, now);

      db.prepare(`INSERT INTO community_roles (id, community_id, name, color, permissions_json, position) VALUES (?, ?, 'Owner', ?, ?, 1)`)
        .run(ownerRoleId, commId, accentColor, JSON.stringify({ manage_channels: true, manage_members: true, manage_knowledge: true }));
      db.prepare(`INSERT INTO community_roles (id, community_id, name, color, permissions_json, position) VALUES (?, ?, 'Member', '#94a3b8', ?, 0)`)
        .run(memberRoleId, commId, JSON.stringify({ manage_channels: false, manage_members: false, manage_knowledge: false }));

      db.prepare(`INSERT INTO community_members (id, community_id, user_id, role_id, is_moderator, joined_at) VALUES (?, ?, ?, ?, 1, ?)`)
        .run(`cm-${crypto.randomUUID()}`, commId, userId, ownerRoleId, now);

      const defaultChannels = [
        { cat: 'GENERAL', name: 'general', type: 'text', topic: 'Main sanctuary chat', pos: 0 },
        { cat: 'GENERAL', name: 'announcements', type: 'text', topic: 'Important community updates', pos: 1 },
        { cat: 'VOICE', name: 'Lounge', type: 'voice', topic: 'Open voice room', pos: 2 },
      ];
      for (const ch of defaultChannels) {
        db.prepare(`INSERT INTO channels (id, community_id, category, name, type, topic, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
          .run(`ch-${crypto.randomUUID()}`, commId, ch.cat, ch.name, ch.type, ch.topic, ch.pos, now);
      }

      db.prepare(`INSERT INTO community_achievements (id, community_id, key, title, description, icon, unlocked_at) VALUES (?, ?, 'first_sanctuary', 'First Lantern Lit', 'Community founded under the night sky', '🌌', ?)`)
        .run(`ach-${crypto.randomUUID()}`, commId, now);
    });

    tx();
    hub.pushAdminMetrics();
    res.status(201).json({ id: commId, inviteCode });
  });

  // Join Community by Invite Code or ID
  router.post('/communities/join', requireAuth, (req: AuthRequest, res: Response) => {
    const code = sanitizeText(req.body.inviteCode, 32).toUpperCase();
    const commIdParam = sanitizeText(req.body.communityId, 100);
    const comm = (
      commIdParam
        ? db.prepare(`SELECT * FROM communities WHERE id = ?`).get(commIdParam)
        : db.prepare(`SELECT * FROM communities WHERE invite_code = ?`).get(code)
    ) as any;

    if (!comm) return res.status(404).json({ error: 'Community or invite code not found.' });

    const existing = db.prepare(`SELECT 1 FROM community_members WHERE community_id = ? AND user_id = ?`).get(comm.id, req.user!.id);
    if (!existing) {
      const memberRole = db.prepare(`SELECT id FROM community_roles WHERE community_id = ? AND position = 0 LIMIT 1`).get(comm.id) as any;
      db.prepare(`INSERT INTO community_members (id, community_id, user_id, role_id, is_moderator, joined_at) VALUES (?, ?, ?, ?, 0, ?)`)
        .run(`cm-${crypto.randomUUID()}`, comm.id, req.user!.id, memberRole?.id || null, Date.now());

      const count = (db.prepare(`SELECT COUNT(*) as c FROM community_members WHERE community_id = ?`).get(comm.id) as any).c;
      if (count >= 10) {
        db.prepare(`INSERT OR IGNORE INTO community_achievements (id, community_id, key, title, description, icon, unlocked_at) VALUES (?, ?, 'ten_members', 'First 10 Members', 'Community reached 10 members', '🌱', ?)`)
          .run(`ach-${crypto.randomUUID()}`, comm.id, Date.now());
      }
      hub.broadcastToScope(`community:${comm.id}`, { type: 'community:members_refresh', communityId: comm.id });
    }
    res.json({ ok: true, communityId: comm.id });
  });

  // Leave community
  router.post('/communities/:id/leave', requireAuth, (req: AuthRequest, res: Response) => {
    const comm = db.prepare(`SELECT owner_id FROM communities WHERE id = ?`).get(req.params.id) as any;
    if (!comm) return res.status(404).json({ error: 'Community not found.' });
    if (comm.owner_id === req.user!.id) {
      return res.status(400).json({ error: 'Community owner cannot leave without transferring or deleting the community.' });
    }
    db.prepare(`DELETE FROM community_members WHERE community_id = ? AND user_id = ?`).run(req.params.id, req.user!.id);
    hub.broadcastToScope(`community:${req.params.id}`, { type: 'community:members_refresh', communityId: req.params.id });
    res.json({ ok: true });
  });

  // Update Community Personalization & Settings (owner/mod only)
  router.put('/communities/:id', requireAuth, (req: AuthRequest, res: Response) => {
    const commId = req.params.id;
    const comm = db.prepare(`SELECT * FROM communities WHERE id = ?`).get(commId) as any;
    if (!comm) return res.status(404).json({ error: 'Community not found.' });
    const mem = db.prepare(`SELECT is_moderator FROM community_members WHERE community_id = ? AND user_id = ?`).get(commId, req.user!.id) as any;
    if (comm.owner_id !== req.user!.id && !mem?.is_moderator && req.user!.role !== 'admin') {
      return res.status(403).json({ error: 'Moderator or owner permissions required.' });
    }

    const b = req.body;
    const iconUrl = b.icon_url !== undefined ? sanitizeText(b.icon_url, 500) : comm.icon_url;
    const bannerUrl = b.banner_url !== undefined ? sanitizeText(b.banner_url, 500) : comm.banner_url;
    if (!isSafeMediaUrl(iconUrl) || !isSafeMediaUrl(bannerUrl)) {
      return res.status(400).json({ error: 'Invalid media URL.' });
    }

    db.prepare(`
      UPDATE communities SET
        name = ?, description = ?, icon_url = ?, banner_url = ?, accent_color = ?,
        welcome_message = ?, rules = ?, background_overlay = ?, custom_sound = ?,
        ai_assistant_enabled = ?, message_effects_enabled = ?, games_enabled = ?,
        custom_emojis_json = ?, trigger_effects_json = ?
      WHERE id = ?
    `).run(
      sanitizeText(b.name ?? comm.name, 60) || comm.name,
      sanitizeText(b.description ?? comm.description, 400),
      iconUrl,
      bannerUrl,
      validateColor(b.accent_color, comm.accent_color),
      sanitizeText(b.welcome_message ?? comm.welcome_message, 300),
      sanitizeText(b.rules ?? comm.rules, 2000),
      sanitizeText(b.background_overlay ?? comm.background_overlay, 40),
      sanitizeText(b.custom_sound ?? comm.custom_sound, 40),
      b.ai_assistant_enabled !== undefined ? (b.ai_assistant_enabled ? 1 : 0) : comm.ai_assistant_enabled,
      b.message_effects_enabled !== undefined ? (b.message_effects_enabled ? 1 : 0) : comm.message_effects_enabled,
      b.games_enabled !== undefined ? (b.games_enabled ? 1 : 0) : comm.games_enabled,
      Array.isArray(b.customEmojis) ? JSON.stringify(b.customEmojis.slice(0, 24)) : comm.custom_emojis_json,
      b.triggerEffects && typeof b.triggerEffects === 'object' ? JSON.stringify(b.triggerEffects) : comm.trigger_effects_json,
      commId
    );

    hub.broadcastToScope(`community:${commId}`, { type: 'community:updated', communityId: commId });
    res.json({ ok: true });
  });

  // Optional Community AI Assistant (strictly authorized to community + channel)
  router.post('/communities/:id/assistant', requireAuth, rateLimit(15, 60_000), async (req: AuthRequest, res: Response) => {
    const commId = sanitizeText(req.params.id, 100);
    const channelId = sanitizeText(req.body.channelId, 100);
    const prompt = sanitizeText(req.body.prompt, 1000);
    const task = ['chat', 'summarize', 'welcome', 'rules', 'poll', 'event'].includes(req.body.task) ? req.body.task : 'chat';
    const postToChannel = req.body.postToChannel !== false;

    const isMem = db.prepare(`SELECT 1 FROM community_members WHERE community_id = ? AND user_id = ?`).get(commId, req.user!.id);
    if (!isMem && req.user!.role !== 'admin') {
      return res.status(403).json({ error: 'Community membership required.' });
    }
    if (!channelId || !prompt) {
      return res.status(400).json({ error: 'Channel ID and prompt are required.' });
    }

    const prof = db.prepare(`SELECT display_name FROM profiles WHERE user_id = ?`).get(req.user!.id) as any;

    try {
      const result = await runCommunityAssistant({
        communityId: commId,
        channelId,
        requesterUsername: req.user!.username,
        requesterDisplayName: prof?.display_name || req.user!.username,
        prompt,
        task,
      });

      let postedMessage: any = null;
      if (postToChannel) {
        const now = Date.now();
        const msgId = `msg-${crypto.randomUUID()}`;
        let pollId: string | null = null;

        if (task === 'poll' && result.pollSuggestion?.question && Array.isArray(result.pollSuggestion.options) && result.pollSuggestion.options.length >= 2) {
          pollId = `poll-${crypto.randomUUID()}`;
          const opts = result.pollSuggestion.options.slice(0, 6).map((o) => sanitizeText(o, 100)).filter(Boolean);
          if (opts.length >= 2) {
            db.prepare(`INSERT INTO polls (id, scope_type, scope_id, creator_id, question, options_json, allow_multiple, is_anonymous, is_closed, created_at) VALUES (?, 'channel', ?, 'ai-nexus', ?, ?, 0, 0, 0, ?)`)
              .run(pollId, channelId, sanitizeText(result.pollSuggestion.question, 200), JSON.stringify(opts), now);
          } else {
            pollId = null;
          }
        }

        db.prepare(`
          INSERT INTO messages (id, scope_type, scope_id, sender_id, content, poll_id, mentions_json, created_at, updated_at)
          VALUES (?, 'channel', ?, 'ai-nexus', ?, ?, '[]', ?, ?)
        `).run(msgId, channelId, sanitizeText(result.reply, 4000), pollId, now, now);

        const row = db.prepare(`SELECT * FROM messages WHERE id = ?`).get(msgId);
        postedMessage = hydrateMessages([row], commId, req.user!.id)[0];
        hub.broadcastToScope(`channel:${channelId}`, { type: 'message:new', message: postedMessage });
      }

      res.json({ result, message: postedMessage });
    } catch (err: any) {
      res.status(502).json({ error: err?.message || 'Community AI Assistant failed.' });
    }
  });

  // Update Community-Specific User Identity (nickname + community-specific PFP)
  router.put('/communities/:id/identity', requireAuth, (req: AuthRequest, res: Response) => {
    const commId = req.params.id;
    const mem = db.prepare(`SELECT id FROM community_members WHERE community_id = ? AND user_id = ?`).get(commId, req.user!.id);
    if (!mem) return res.status(403).json({ error: 'You are not a member of this community.' });

    const nickname = sanitizeText(req.body.nickname, 40);
    const avatarUrl = sanitizeText(req.body.avatarUrl, 500);
    if (!isSafeMediaUrl(avatarUrl)) return res.status(400).json({ error: 'Invalid avatar URL.' });

    db.prepare(`UPDATE community_members SET nickname = ?, avatar_url = ? WHERE community_id = ? AND user_id = ?`)
      .run(nickname, avatarUrl, commId, req.user!.id);

    hub.broadcastToScope(`community:${commId}`, { type: 'community:members_refresh', communityId: commId });
    res.json({ ok: true });
  });

  // Community Members list
  router.get('/communities/:id/members', requireAuth, (req: AuthRequest, res: Response) => {
    const commId = req.params.id;
    const isMember = db.prepare(`SELECT 1 FROM community_members WHERE community_id = ? AND user_id = ?`).get(commId, req.user!.id);
    if (!isMember && req.user!.role !== 'admin') {
      return res.status(403).json({ error: 'Membership required.' });
    }

    const rows = db
      .prepare(
        `SELECT cm.user_id, cm.is_moderator, cm.nickname, cm.avatar_url as comm_avatar_url, cm.joined_at,
                cr.name as role_name, cr.color as role_color,
                u.username, u.is_bot,
                p.display_name, p.avatar_url, p.accent_color, p.current_activity, p.show_activity,
                up.presence_privacy
         FROM community_members cm
         JOIN users u ON u.id = cm.user_id
         JOIN profiles p ON p.user_id = cm.user_id
         JOIN user_preferences up ON up.user_id = cm.user_id
         LEFT JOIN community_roles cr ON cr.id = cm.role_id
         WHERE cm.community_id = ? AND u.status = 'active'`
      )
      .all(commId) as any[];

    const members = rows.map((r) => {
      let presence = hub.getEffectivePresence(r.user_id, req.user!.role === 'admin');
      if (r.user_id !== req.user!.id && req.user!.role !== 'admin' && r.presence_privacy === 'nobody') {
        presence = 'offline';
      }
      return {
        userId: r.user_id,
        username: r.username,
        isBot: Boolean(r.is_bot),
        isModerator: Boolean(r.is_moderator),
        roleName: r.role_name || 'Member',
        roleColor: r.role_color || '#94a3b8',
        displayName: r.nickname || r.display_name,
        globalDisplayName: r.display_name,
        avatarUrl: r.comm_avatar_url || r.avatar_url,
        accentColor: r.accent_color,
        presence,
        activity: r.show_activity ? r.current_activity : '',
      };
    });

    res.json({ members });
  });

  // Manage Community Member (promote/demote mod or kick)
  router.post('/communities/:id/members/:targetId', requireAuth, (req: AuthRequest, res: Response) => {
    const commId = req.params.id;
    const targetId = req.params.targetId;
    const comm = db.prepare(`SELECT owner_id FROM communities WHERE id = ?`).get(commId) as any;
    if (!comm) return res.status(404).json({ error: 'Community not found.' });

    const actor = db.prepare(`SELECT is_moderator FROM community_members WHERE community_id = ? AND user_id = ?`).get(commId, req.user!.id) as any;
    if (comm.owner_id !== req.user!.id && !actor?.is_moderator && req.user!.role !== 'admin') {
      return res.status(403).json({ error: 'Moderator permissions required.' });
    }
    if (targetId === comm.owner_id) return res.status(400).json({ error: 'Cannot modify community owner.' });

    const action = req.body.action;
    if (action === 'kick') {
      db.prepare(`DELETE FROM community_members WHERE community_id = ? AND user_id = ?`).run(commId, targetId);
    } else if (action === 'toggle_mod') {
      db.prepare(`UPDATE community_members SET is_moderator = CASE WHEN is_moderator = 1 THEN 0 ELSE 1 END WHERE community_id = ? AND user_id = ?`)
        .run(commId, targetId);
    }
    hub.broadcastToScope(`community:${commId}`, { type: 'community:members_refresh', communityId: commId });
    res.json({ ok: true });
  });

  // Create Channel in Community
  router.post('/communities/:id/channels', requireAuth, (req: AuthRequest, res: Response) => {
    const commId = req.params.id;
    const comm = db.prepare(`SELECT owner_id FROM communities WHERE id = ?`).get(commId) as any;
    if (!comm) return res.status(404).json({ error: 'Community not found.' });
    const actor = db.prepare(`SELECT is_moderator FROM community_members WHERE community_id = ? AND user_id = ?`).get(commId, req.user!.id) as any;
    if (comm.owner_id !== req.user!.id && !actor?.is_moderator && req.user!.role !== 'admin') {
      return res.status(403).json({ error: 'Moderator permissions required.' });
    }

    const name = sanitizeText(req.body.name, 40);
    const category = sanitizeText(req.body.category || 'GENERAL', 24).toUpperCase();
    const type = ['text', 'voice', 'video', 'games', 'knowledge', 'events'].includes(req.body.type) ? req.body.type : 'text';
    const topic = sanitizeText(req.body.topic, 180);
    if (!name) return res.status(400).json({ error: 'Channel name is required.' });

    const chId = `ch-${crypto.randomUUID()}`;
    const pos = (db.prepare(`SELECT COUNT(*) as c FROM channels WHERE community_id = ?`).get(commId) as any).c;
    db.prepare(`INSERT INTO channels (id, community_id, category, name, type, topic, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(chId, commId, category, name, type, topic, pos, Date.now());

    hub.broadcastToScope(`community:${commId}`, { type: 'community:updated', communityId: commId });
    res.status(201).json({ id: chId });
  });

  // DMs & Group DMs
  router.get('/dms', requireAuth, (req: AuthRequest, res: Response) => {
    const userId = req.user!.id;
    const dms = db
      .prepare(`SELECT * FROM direct_messages WHERE user1_id = ? OR user2_id = ? ORDER BY last_message_at DESC`)
      .all(userId, userId) as any[];

    const formattedDms = dms.map((d) => {
      const otherId = d.user1_id === userId ? d.user2_id : d.user1_id;
      const other = db
        .prepare(`SELECT u.id, u.username, p.display_name, p.avatar_url, p.accent_color FROM users u JOIN profiles p ON p.user_id = u.id WHERE u.id = ?`)
        .get(otherId) as any;
      return {
        id: d.id,
        lastMessageAt: d.last_message_at,
        peer: other
          ? {
              ...other,
              presence: hub.getEffectivePresence(otherId, req.user!.role === 'admin'),
            }
          : null,
      };
    });

    const groups = db
      .prepare(
        `SELECT g.*, gm.is_admin as my_is_admin
         FROM group_messages g
         JOIN group_members gm ON gm.group_id = g.id
         WHERE gm.user_id = ?
         ORDER BY g.last_message_at DESC`
      )
      .all(userId) as any[];

    const hydratedGroups = groups.map((g) => {
      const members = db
        .prepare(
          `SELECT gm.user_id, gm.is_admin, u.username, p.display_name, p.avatar_url
           FROM group_members gm
           JOIN users u ON u.id = gm.user_id
           JOIN profiles p ON p.user_id = gm.user_id
           WHERE gm.group_id = ?`
        )
        .all(g.id) as any[];
      return {
        ...g,
        members: members.map((m) => ({
          ...m,
          presence: hub.getEffectivePresence(m.user_id, req.user!.role === 'admin'),
        })),
      };
    });

    res.json({ dms: formattedDms, groups: hydratedGroups });
  });

  router.post('/dms/open', requireAuth, (req: AuthRequest, res: Response) => {
    const me = req.user!.id;
    const targetId = sanitizeText(req.body.targetUserId, 100);
    if (!targetId || targetId === me) return res.status(400).json({ error: 'Valid target user required.' });

    const blocked = db
      .prepare(`SELECT 1 FROM friendships WHERE ((requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)) AND status = 'blocked'`)
      .get(me, targetId, targetId, me);
    if (blocked) return res.status(403).json({ error: 'Cannot message this user due to block settings.' });

    const targetPrefs = db.prepare(`SELECT dm_privacy FROM user_preferences WHERE user_id = ?`).get(targetId) as any;
    if (targetPrefs?.dm_privacy === 'none') {
      return res.status(403).json({ error: 'This user has disabled direct messages.' });
    }
    if (targetPrefs?.dm_privacy === 'friends') {
      const fr = db
        .prepare(`SELECT 1 FROM friendships WHERE ((requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)) AND status = 'accepted'`)
        .get(me, targetId, targetId, me);
      if (!fr) return res.status(403).json({ error: 'This user only accepts DMs from friends.' });
    }

    const [u1, u2] = [me, targetId].sort();
    let dm = db.prepare(`SELECT * FROM direct_messages WHERE user1_id = ? AND user2_id = ?`).get(u1, u2) as any;
    if (!dm) {
      const now = Date.now();
      const id = `dm-${crypto.randomUUID()}`;
      db.prepare(`INSERT INTO direct_messages (id, user1_id, user2_id, created_at, last_message_at) VALUES (?, ?, ?, ?, ?)`)
        .run(id, u1, u2, now, now);
      dm = { id };
    }
    res.json({ id: dm.id });
  });

  router.post('/groups', requireAuth, (req: AuthRequest, res: Response) => {
    const me = req.user!.id;
    const name = sanitizeText(req.body.name, 60);
    const description = sanitizeText(req.body.description, 240);
    const avatarUrl = sanitizeText(req.body.avatarUrl || '/src/assets/images/avatar_nexus_ai.jpg', 500);
    const memberIds = Array.isArray(req.body.memberIds) ? req.body.memberIds.map((x: unknown) => sanitizeText(x, 100)).filter(Boolean) : [];
    if (name.length < 2) return res.status(400).json({ error: 'Group name must be at least 2 characters.' });

    const now = Date.now();
    const groupId = `grp-${crypto.randomUUID()}`;
    const inviteCode = `GRP-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    const tx = db.transaction(() => {
      db.prepare(`INSERT INTO group_messages (id, owner_id, name, description, avatar_url, invite_code, created_at, last_message_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(groupId, me, name, description, avatarUrl, inviteCode, now, now);
      db.prepare(`INSERT INTO group_members (group_id, user_id, is_admin, joined_at) VALUES (?, ?, 1, ?)`)
        .run(groupId, me, now);
      for (const uid of memberIds) {
        if (uid !== me) {
          db.prepare(`INSERT OR IGNORE INTO group_members (group_id, user_id, is_admin, joined_at) VALUES (?, ?, 0, ?)`)
            .run(groupId, uid, now);
          const notifId = `notif-${crypto.randomUUID()}`;
          db.prepare(`INSERT INTO notifications (id, user_id, type, title, body, link_scope_type, link_scope_id, actor_id, is_read, created_at) VALUES (?, ?, 'group_invite', 'Added to Group', ?, 'group', ?, ?, 0, ?)`)
            .run(notifId, uid, `You were added to group "${name}".`, groupId, me, now);
          hub.sendToUser(uid, { type: 'notification:new', id: notifId });
          hub.sendToUser(uid, { type: 'dms:refresh' });
        }
      }
    });
    tx();
    res.status(201).json({ id: groupId, inviteCode });
  });

  router.post('/groups/:id/members', requireAuth, (req: AuthRequest, res: Response) => {
    const groupId = req.params.id;
    const actor = db.prepare(`SELECT is_admin FROM group_members WHERE group_id = ? AND user_id = ?`).get(groupId, req.user!.id) as any;
    if (!actor?.is_admin) return res.status(403).json({ error: 'Group admin rights required.' });

    const targetId = sanitizeText(req.body.userId, 100);
    const action = req.body.action || 'add';
    if (!targetId) return res.status(400).json({ error: 'User ID required.' });

    if (action === 'remove') {
      db.prepare(`DELETE FROM group_members WHERE group_id = ? AND user_id = ?`).run(groupId, targetId);
    } else {
      db.prepare(`INSERT OR IGNORE INTO group_members (group_id, user_id, is_admin, joined_at) VALUES (?, ?, 0, ?)`)
        .run(groupId, targetId, Date.now());
    }
    hub.sendToUser(targetId, { type: 'dms:refresh' });
    hub.broadcastToScope(`group:${groupId}`, { type: 'dms:refresh' });
    res.json({ ok: true });
  });

  // Fetch Messages (with pagination)
  router.get('/messages', requireAuth, (req: AuthRequest, res: Response) => {
    const scopeType = sanitizeText(req.query.scopeType, 16);
    const scopeId = sanitizeText(req.query.scopeId, 100);
    const before = Number(req.query.before || 0);
    const limit = Math.min(60, Math.max(10, Number(req.query.limit || 40)));

    const access = canAccessScope(req.user!.id, scopeType, scopeId);
    if (!access.allowed) return res.status(403).json({ error: 'You do not have access to this conversation.' });

    const rows = (
      before > 0
        ? db.prepare(`SELECT * FROM messages WHERE scope_type = ? AND scope_id = ? AND created_at < ? ORDER BY created_at DESC LIMIT ?`).all(scopeType, scopeId, before, limit)
        : db.prepare(`SELECT * FROM messages WHERE scope_type = ? AND scope_id = ? ORDER BY created_at DESC LIMIT ?`).all(scopeType, scopeId, limit)
    ) as any[];

    const now = Date.now();
    db.prepare(`INSERT OR REPLACE INTO message_reads (scope_type, scope_id, user_id, last_read_at) VALUES (?, ?, ?, ?)`)
      .run(scopeType, scopeId, req.user!.id, now);

    res.json({ messages: hydrateMessages(rows.reverse(), access.communityId, req.user!.id) });
  });

  // Send Message (supports text, GIF, attachments, reply, poll, @mentions, trigger effects)
  router.post('/messages', requireAuth, (req: AuthRequest, res: Response) => {
    const userId = req.user!.id;
    const scopeType = sanitizeText(req.body.scopeType, 16);
    const scopeId = sanitizeText(req.body.scopeId, 100);
    const content = sanitizeText(req.body.content, 4000);
    const gifUrl = sanitizeText(req.body.gifUrl, 500);
    const replyToId = req.body.replyToId ? sanitizeText(req.body.replyToId, 100) : null;
    const attachments = Array.isArray(req.body.attachments) ? req.body.attachments.slice(0, 6) : [];
    const pollInput = req.body.poll;

    const access = canAccessScope(userId, scopeType, scopeId);
    if (!access.allowed) return res.status(403).json({ error: 'Access denied to this conversation.' });

    if (!content && !gifUrl && attachments.length === 0 && !pollInput) {
      return res.status(400).json({ error: 'Message cannot be empty.' });
    }

    const now = Date.now();
    const msgId = `msg-${crypto.randomUUID()}`;
    let pollId: string | null = null;

    // Detect trigger effects in community
    let effectTrigger = '';
    if (access.communityId && content) {
      const comm = db.prepare(`SELECT message_effects_enabled, trigger_effects_json FROM communities WHERE id = ?`).get(access.communityId) as any;
      if (comm?.message_effects_enabled) {
        const triggers = JSON.parse(comm.trigger_effects_json || '{}') as Record<string, string>;
        const lower = content.toLowerCase();
        for (const [phrase, effect] of Object.entries(triggers)) {
          if (lower.includes(phrase.toLowerCase())) {
            effectTrigger = effect;
            break;
          }
        }
      }
    }

    // Extract @mentions
    const mentionMatches = [...content.matchAll(/@([a-zA-Z0-9_.-]{2,32})/g)].map((m) => m[1]);
    const uniqueMentions = Array.from(new Set(mentionMatches));

    const tx = db.transaction(() => {
      if (pollInput && pollInput.question && Array.isArray(pollInput.options) && pollInput.options.length >= 2) {
        pollId = `poll-${crypto.randomUUID()}`;
        const opts = pollInput.options.slice(0, 6).map((o: unknown) => sanitizeText(o, 100)).filter(Boolean);
        db.prepare(`INSERT INTO polls (id, scope_type, scope_id, creator_id, question, options_json, allow_multiple, is_anonymous, is_closed, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`)
          .run(pollId, scopeType, scopeId, userId, sanitizeText(pollInput.question, 200), JSON.stringify(opts), pollInput.allowMultiple ? 1 : 0, pollInput.isAnonymous ? 1 : 0, now);
      }

      db.prepare(`
        INSERT INTO messages (id, scope_type, scope_id, sender_id, reply_to_id, content, gif_url, poll_id, effect_trigger, mentions_json, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(msgId, scopeType, scopeId, userId, replyToId, content, gifUrl, pollId, effectTrigger, JSON.stringify(uniqueMentions), now, now);

      for (const att of attachments) {
        const url = sanitizeText(att.fileUrl, 500);
        if (isSafeMediaUrl(url)) {
          db.prepare(`INSERT INTO message_attachments (id, message_id, file_url, file_name, mime_type, size_bytes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`)
            .run(`att-${crypto.randomUUID()}`, msgId, url, sanitizeText(att.fileName, 120), sanitizeText(att.mimeType, 80), Number(att.sizeBytes || 0), now);
        }
      }

      if (scopeType === 'dm') {
        db.prepare(`UPDATE direct_messages SET last_message_at = ? WHERE id = ?`).run(now, scopeId);
      } else if (scopeType === 'group') {
        db.prepare(`UPDATE group_messages SET last_message_at = ? WHERE id = ?`).run(now, scopeId);
      }
    });

    tx();
    hub.recordMessageMetric();

    const row = db.prepare(`SELECT * FROM messages WHERE id = ?`).get(msgId);
    const hydrated = hydrateMessages([row], access.communityId, userId)[0];

    hub.broadcastToScope(`${scopeType}:${scopeId}`, { type: 'message:new', message: hydrated });

    // Send mention / DM notifications
    const senderName = hydrated.sender?.displayName || req.user!.username;
    for (const uname of uniqueMentions) {
      const targetUser = db.prepare(`SELECT id FROM users WHERE username = ? AND is_bot = 0`).get(uname) as any;
      if (targetUser && targetUser.id !== userId) {
        const prefs = db.prepare(`SELECT mention_privacy FROM user_preferences WHERE user_id = ?`).get(targetUser.id) as any;
        if (prefs?.mention_privacy !== 'friends' || db.prepare(`SELECT 1 FROM friendships WHERE ((requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)) AND status = 'accepted'`).get(userId, targetUser.id, targetUser.id, userId)) {
          const notifId = `notif-${crypto.randomUUID()}`;
          db.prepare(`INSERT INTO notifications (id, user_id, type, title, body, link_scope_type, link_scope_id, actor_id, is_read, created_at) VALUES (?, ?, 'mention', 'Mentioned you', ?, ?, ?, ?, 0, ?)`)
            .run(notifId, targetUser.id, `${senderName}: ${content.slice(0, 100)}`, scopeType, scopeId, userId, now);
          hub.sendToUser(targetUser.id, { type: 'notification:new', id: notifId, sound: 'mention' });
        }
      }
    }

    if (scopeType === 'dm') {
      const dm = db.prepare(`SELECT user1_id, user2_id FROM direct_messages WHERE id = ?`).get(scopeId) as any;
      const peerId = dm.user1_id === userId ? dm.user2_id : dm.user1_id;
      const notifId = `notif-${crypto.randomUUID()}`;
      db.prepare(`INSERT INTO notifications (id, user_id, type, title, body, link_scope_type, link_scope_id, actor_id, is_read, created_at) VALUES (?, ?, 'dm', ?, ?, 'dm', ?, ?, 0, ?)`)
        .run(notifId, peerId, `Message from ${senderName}`, content.slice(0, 100) || 'Sent media', scopeId, userId, now);
      hub.sendToUser(peerId, { type: 'notification:new', id: notifId, sound: 'message' });
    }

    res.status(201).json({ message: hydrated });
  });

  // Edit Message
  router.put('/messages/:id', requireAuth, (req: AuthRequest, res: Response) => {
    const msg = db.prepare(`SELECT * FROM messages WHERE id = ?`).get(req.params.id) as any;
    if (!msg) return res.status(404).json({ error: 'Message not found.' });
    if (msg.sender_id !== req.user!.id) return res.status(403).json({ error: 'You can only edit your own messages.' });

    const content = sanitizeText(req.body.content, 4000);
    if (!content) return res.status(400).json({ error: 'Message content required.' });

    const now = Date.now();
    db.prepare(`UPDATE messages SET content = ?, is_edited = 1, updated_at = ? WHERE id = ?`).run(content, now, msg.id);
    const updatedRow = db.prepare(`SELECT * FROM messages WHERE id = ?`).get(msg.id);
    const access = canAccessScope(req.user!.id, msg.scope_type, msg.scope_id);
    const hydrated = hydrateMessages([updatedRow], access.communityId, req.user!.id)[0];

    hub.broadcastToScope(`${msg.scope_type}:${msg.scope_id}`, { type: 'message:updated', message: hydrated });
    res.json({ message: hydrated });
  });

  // Delete Message
  router.delete('/messages/:id', requireAuth, (req: AuthRequest, res: Response) => {
    const msg = db.prepare(`SELECT * FROM messages WHERE id = ?`).get(req.params.id) as any;
    if (!msg) return res.status(404).json({ error: 'Message not found.' });

    let canDelete = msg.sender_id === req.user!.id || req.user!.role === 'admin';
    if (!canDelete && msg.scope_type === 'channel') {
      const ch = db.prepare(`SELECT community_id FROM channels WHERE id = ?`).get(msg.scope_id) as any;
      if (ch) {
        const mem = db.prepare(`SELECT is_moderator FROM community_members WHERE community_id = ? AND user_id = ?`).get(ch.community_id, req.user!.id) as any;
        if (mem?.is_moderator) canDelete = true;
      }
    }
    if (!canDelete) return res.status(403).json({ error: 'Permission denied.' });

    const now = Date.now();
    // Preserve original content, gif_url, and attachments in SQLite for admin audit & retention policies
    db.prepare(`UPDATE messages SET is_deleted = 1, deleted_at = ?, updated_at = ? WHERE id = ?`).run(now, now, msg.id);
    hub.broadcastToScope(`${msg.scope_type}:${msg.scope_id}`, { type: 'message:deleted', messageId: msg.id });
    res.json({ ok: true });
  });

  // Toggle Message Reaction
  router.post('/messages/:id/react', requireAuth, (req: AuthRequest, res: Response) => {
    const emoji = sanitizeText(req.body.emoji, 16);
    if (!emoji) return res.status(400).json({ error: 'Emoji required.' });

    const msg = db.prepare(`SELECT * FROM messages WHERE id = ?`).get(req.params.id) as any;
    if (!msg) return res.status(404).json({ error: 'Message not found.' });

    const existing = db.prepare(`SELECT id FROM message_reactions WHERE message_id = ? AND user_id = ? AND emoji = ?`).get(msg.id, req.user!.id, emoji) as any;
    if (existing) {
      db.prepare(`DELETE FROM message_reactions WHERE id = ?`).run(existing.id);
    } else {
      db.prepare(`INSERT INTO message_reactions (id, message_id, user_id, emoji, created_at) VALUES (?, ?, ?, ?, ?)`)
        .run(`rx-${crypto.randomUUID()}`, msg.id, req.user!.id, emoji, Date.now());
    }

    const access = canAccessScope(req.user!.id, msg.scope_type, msg.scope_id);
    const hydrated = hydrateMessages([msg], access.communityId, req.user!.id)[0];
    hub.broadcastToScope(`${msg.scope_type}:${msg.scope_id}`, { type: 'message:updated', message: hydrated });
    res.json({ message: hydrated });
  });

  // Polls: Vote & Close
  router.post('/polls/:id/vote', requireAuth, (req: AuthRequest, res: Response) => {
    const poll = db.prepare(`SELECT * FROM polls WHERE id = ?`).get(req.params.id) as any;
    if (!poll) return res.status(404).json({ error: 'Poll not found.' });
    const access = canAccessScope(req.user!.id, poll.scope_type, poll.scope_id);
    if (!access.allowed) return res.status(403).json({ error: 'You do not have access to this poll.' });
    if (poll.is_closed) return res.status(400).json({ error: 'This poll is closed.' });

    const optionIndex = Number(req.body.optionIndex);
    const options = JSON.parse(poll.options_json);
    if (!Number.isInteger(optionIndex) || optionIndex < 0 || optionIndex >= options.length) {
      return res.status(400).json({ error: 'Invalid poll option.' });
    }

    const existing = db.prepare(`SELECT id FROM poll_votes WHERE poll_id = ? AND user_id = ? AND option_index = ?`).get(poll.id, req.user!.id, optionIndex) as any;
    if (existing) {
      db.prepare(`DELETE FROM poll_votes WHERE id = ?`).run(existing.id);
    } else {
      if (!poll.allow_multiple) {
        db.prepare(`DELETE FROM poll_votes WHERE poll_id = ? AND user_id = ?`).run(poll.id, req.user!.id);
      }
      db.prepare(`INSERT INTO poll_votes (id, poll_id, user_id, option_index, created_at) VALUES (?, ?, ?, ?, ?)`)
        .run(`pv-${crypto.randomUUID()}`, poll.id, req.user!.id, optionIndex, Date.now());
    }

    const msg = db.prepare(`SELECT * FROM messages WHERE poll_id = ?`).get(poll.id) as any;
    if (msg) {
      const hydrated = hydrateMessages([msg], access.communityId, req.user!.id)[0];
      hub.broadcastToScope(`${msg.scope_type}:${msg.scope_id}`, { type: 'message:updated', message: hydrated });
      return res.json({ message: hydrated });
    }
    res.json({ ok: true });
  });

  router.post('/polls/:id/close', requireAuth, (req: AuthRequest, res: Response) => {
    const poll = db.prepare(`SELECT * FROM polls WHERE id = ?`).get(req.params.id) as any;
    if (!poll) return res.status(404).json({ error: 'Poll not found.' });
    if (poll.creator_id !== req.user!.id && req.user!.role !== 'admin') {
      return res.status(403).json({ error: 'Only the poll creator can close this poll.' });
    }
    const access = canAccessScope(req.user!.id, poll.scope_type, poll.scope_id);
    db.prepare(`UPDATE polls SET is_closed = 1 WHERE id = ?`).run(poll.id);
    const msg = db.prepare(`SELECT * FROM messages WHERE poll_id = ?`).get(poll.id) as any;
    if (msg) {
      const hydrated = hydrateMessages([msg], access.communityId, req.user!.id)[0];
      hub.broadcastToScope(`${msg.scope_type}:${msg.scope_id}`, { type: 'message:updated', message: hydrated });
    }
    res.json({ ok: true });
  });

  return router;
}
