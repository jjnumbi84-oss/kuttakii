import express from 'express';
import crypto from 'crypto';
import type { Response } from 'express';
import { db } from '../db.ts';
import { requireAdmin, type AuthRequest } from '../auth.ts';
import { sanitizeText, hashPassword } from '../security.ts';
import type { RealtimeHub } from '../realtime.ts';
import { hydrateMessages } from './communitiesAndMessages.ts';

function recordAudit(adminId: string, actionType: string, targetType: string, targetId: string, reason: string, metadata: unknown = {}) {
  db.prepare(`
    INSERT INTO admin_actions (id, admin_id, action_type, target_type, target_id, reason, metadata_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(`act-${crypto.randomUUID()}`, adminId, actionType, targetType, targetId, reason, JSON.stringify(metadata), Date.now());
}

export function createAdminRouter(hub: RealtimeHub) {
  const router = express.Router();

  // All routes strictly enforce server-side admin verification
  router.use(requireAdmin);

  router.get('/metrics', (_req: AuthRequest, res: Response) => {
    const atmosphereRow = db.prepare(`SELECT value_json FROM global_state WHERE key = 'atmosphere'`).get() as any;
    res.json({
      metrics: hub.getMetrics(),
      atmosphere: atmosphereRow ? JSON.parse(atmosphereRow.value_json) : { auroraActivity: 34, worldStormActive: false },
    });
  });

  router.get('/users', (_req: AuthRequest, res: Response) => {
    const users = db
      .prepare(
        `SELECT u.id, u.username, u.role, u.status, u.presence, u.is_bot, u.created_at, u.last_active_at,
                p.display_name, p.avatar_url
         FROM users u
         JOIN profiles p ON p.user_id = u.id
         WHERE u.is_bot = 0
         ORDER BY u.created_at DESC`
      )
      .all() as any[];

    const enriched = users.map((u) => {
      const memberships = db
        .prepare(`SELECT c.id, c.name FROM community_members cm JOIN communities c ON c.id = cm.community_id WHERE cm.user_id = ?`)
        .all(u.id);
      const activeSessions = db
        .prepare(`SELECT id, device_label, last_active_at FROM user_sessions WHERE user_id = ? AND is_revoked = 0`)
        .all(u.id);
      const reportCount = (
        db.prepare(`SELECT COUNT(*) as c FROM reports WHERE entity_type = 'user' AND entity_id = ?`).get(u.id) as any
      ).c;

      return {
        ...u,
        effectivePresence: hub.getEffectivePresence(u.id, true),
        memberships,
        activeSessions,
        reportCount,
      };
    });

    res.json({ users: enriched });
  });

  // Full Platform Overview (Communities, Groups, Active Calls, Stories, Recent Account Activity, Retention)
  router.get('/overview', (_req: AuthRequest, res: Response) => {
    const communities = db
      .prepare(
        `SELECT c.id, c.name, c.description, c.invite_code, c.ai_assistant_enabled, c.created_at,
                u.username as owner_username,
                (SELECT COUNT(*) FROM community_members cm WHERE cm.community_id = c.id) as member_count,
                (SELECT COUNT(*) FROM channels ch WHERE ch.community_id = c.id) as channel_count
         FROM communities c
         JOIN users u ON u.id = c.owner_id
         ORDER BY c.created_at DESC`
      )
      .all();

    const groups = db
      .prepare(
        `SELECT g.id, g.name, g.description, g.created_at, g.last_message_at,
                u.username as owner_username,
                (SELECT COUNT(*) FROM group_members gm WHERE gm.group_id = g.id) as member_count
         FROM group_messages g
         JOIN users u ON u.id = g.owner_id
         ORDER BY g.last_message_at DESC`
      )
      .all();

    const activeCalls = db
      .prepare(
        `SELECT c.*, u.username as caller_username,
                (SELECT COUNT(*) FROM call_participants cp WHERE cp.call_id = c.id AND cp.left_at IS NULL) as participant_count
         FROM calls c
         JOIN users u ON u.id = c.caller_id
         WHERE c.status = 'active'
         ORDER BY c.started_at DESC`
      )
      .all();

    const activeStories = db
      .prepare(
        `SELECT s.id, s.user_id, s.media_type, s.media_url, s.text_content, s.created_at, s.expires_at,
                u.username, p.display_name
         FROM stories s
         JOIN users u ON u.id = s.user_id
         JOIN profiles p ON p.user_id = s.user_id
         WHERE s.expires_at > ?
         ORDER BY s.created_at DESC`
      )
      .all(Date.now());

    const recentActivity = db
      .prepare(
        `SELECT u.id, u.username, u.role, u.status, u.presence, u.created_at, u.last_active_at, p.display_name
         FROM users u
         JOIN profiles p ON p.user_id = u.id
         WHERE u.is_bot = 0
         ORDER BY u.last_active_at DESC
         LIMIT 25`
      )
      .all();

    const retentionRow = db.prepare(`SELECT value_json FROM global_state WHERE key = 'retention'`).get() as any;
    const retention = retentionRow ? JSON.parse(retentionRow.value_json) : { deletedMessageRetentionDays: 30 };

    res.json({ communities, groups, activeCalls, activeStories, recentActivity, retention });
  });

  router.get('/recovery-requests', (_req: AuthRequest, res: Response) => {
    const rows = db
      .prepare(
        `SELECT pr.*, p.display_name, u.status as user_status
         FROM password_reset_requests pr
         JOIN users u ON u.id = pr.user_id
         JOIN profiles p ON p.user_id = pr.user_id
         ORDER BY CASE pr.status WHEN 'PENDING' THEN 0 WHEN 'CODE_ISSUED' THEN 1 ELSE 2 END, pr.created_at DESC
         LIMIT 50`
      )
      .all();
    res.json({ requests: rows });
  });

  router.post('/users/:id/reset-code', (req: AuthRequest, res: Response) => {
    const targetId = sanitizeText(req.params.id, 100);
    const reason = sanitizeText(req.body.reason || 'Administrator-assisted password recovery', 300);
    const target = db.prepare(`SELECT id, username FROM users WHERE id = ? AND is_bot = 0`).get(targetId) as any;
    if (!target) return res.status(404).json({ error: 'User not found.' });

    const rawBytes = crypto.randomBytes(4).toString('hex').toUpperCase();
    const resetCode = `AUR-${rawBytes.slice(0, 4)}-${rawBytes.slice(4, 8)}`;
    const now = Date.now();
    const expiresAt = now + 86400_000;
    const hash = hashPassword(resetCode);

    db.prepare(`UPDATE users SET recovery_code_hash = ?, recovery_code_expires_at = ? WHERE id = ?`).run(hash, expiresAt, targetId);
    db.prepare(`UPDATE password_reset_requests SET status = 'CODE_ISSUED', issued_by = ?, updated_at = ? WHERE user_id = ? AND status = 'PENDING'`)
      .run(req.user!.id, now, targetId);

    recordAudit(req.user!.id, 'ADMIN_ISSUED_PASSWORD_RESET', 'user', targetId, reason, { username: target.username, expiresAt });
    res.json({ resetCode, expiresAt, username: target.username });
  });

  router.post('/recovery-requests/:id/dismiss', (req: AuthRequest, res: Response) => {
    const id = sanitizeText(req.params.id, 100);
    db.prepare(`UPDATE password_reset_requests SET status = 'DISMISSED', issued_by = ?, updated_at = ? WHERE id = ?`)
      .run(req.user!.id, Date.now(), id);
    res.json({ ok: true });
  });

  router.post('/users/:id/action', (req: AuthRequest, res: Response) => {
    const targetId = sanitizeText(req.params.id, 100);
    const action = sanitizeText(req.body.action, 32);
    const reason = sanitizeText(req.body.reason || 'Administrative moderation action', 300);

    const target = db.prepare(`SELECT * FROM users WHERE id = ? AND is_bot = 0`).get(targetId) as any;
    if (!target) return res.status(404).json({ error: 'User not found.' });
    if (target.id === req.user!.id && ['suspend', 'disable', 'remove'].includes(action)) {
      return res.status(400).json({ error: 'Cannot perform destructive action on your own active admin account.' });
    }

    if (action === 'suspend') {
      db.prepare(`UPDATE users SET status = 'suspended' WHERE id = ?`).run(targetId);
      const sids = (db.prepare(`SELECT id FROM user_sessions WHERE user_id = ? AND is_revoked = 0`).all(targetId) as any[]).map((s) => s.id);
      db.prepare(`UPDATE user_sessions SET is_revoked = 1 WHERE user_id = ?`).run(targetId);
      hub.disconnectSessions(sids);
      recordAudit(req.user!.id, 'SUSPEND_USER', 'user', targetId, reason, { username: target.username });
    } else if (action === 'restore') {
      db.prepare(`UPDATE users SET status = 'active' WHERE id = ?`).run(targetId);
      recordAudit(req.user!.id, 'RESTORE_USER', 'user', targetId, reason, { username: target.username });
    } else if (action === 'disable' || action === 'remove') {
      db.prepare(`UPDATE users SET status = 'disabled' WHERE id = ?`).run(targetId);
      const sids = (db.prepare(`SELECT id FROM user_sessions WHERE user_id = ? AND is_revoked = 0`).all(targetId) as any[]).map((s) => s.id);
      db.prepare(`UPDATE user_sessions SET is_revoked = 1 WHERE user_id = ?`).run(targetId);
      hub.disconnectSessions(sids);
      recordAudit(req.user!.id, action === 'remove' ? 'REMOVE_USER' : 'DISABLE_USER', 'user', targetId, reason, { username: target.username });
    } else if (action === 'force_logout') {
      const sids = (db.prepare(`SELECT id FROM user_sessions WHERE user_id = ? AND is_revoked = 0`).all(targetId) as any[]).map((s) => s.id);
      db.prepare(`UPDATE user_sessions SET is_revoked = 1 WHERE user_id = ?`).run(targetId);
      hub.disconnectSessions(sids);
      recordAudit(req.user!.id, 'FORCE_LOGOUT', 'user', targetId, reason, { revokedCount: sids.length });
    } else if (action === 'toggle_role') {
      return res.status(403).json({ error: 'Administrator role is locked to the designated administrator.' });
    } else {
      return res.status(400).json({ error: 'Unknown admin user action.' });
    }

    hub.pushAdminMetrics();
    res.json({ ok: true });
  });

  // Admin Invisible Presence control
  router.post('/presence', (req: AuthRequest, res: Response) => {
    const presence = req.body.presence;
    if (!['online', 'idle', 'dnd', 'invisible'].includes(presence)) {
      return res.status(400).json({ error: 'Invalid admin presence state.' });
    }
    db.prepare(`UPDATE users SET presence = ? WHERE id = ?`).run(presence, req.user!.id);
    recordAudit(
      req.user!.id,
      presence === 'invisible' ? 'ACTIVATE_INVISIBLE_PRESENCE' : 'SET_ADMIN_PRESENCE',
      'user',
      req.user!.id,
      `Admin changed presence visibility to ${presence}`,
      { presence }
    );
    hub.broadcastPresence(req.user!.id);
    res.json({ ok: true, presence });
  });

  // Moderation & Reports Queue
  router.get('/reports', (_req: AuthRequest, res: Response) => {
    const rows = db
      .prepare(
        `SELECT r.*, u.username as reporter_username, p.display_name as reporter_name
         FROM reports r
         JOIN users u ON u.id = r.reporter_id
         JOIN profiles p ON p.user_id = r.reporter_id
         ORDER BY CASE r.status WHEN 'OPEN' THEN 0 WHEN 'REVIEWING' THEN 1 ELSE 2 END, r.created_at DESC`
      )
      .all() as any[];

    const hydrated = rows.map((r) => {
      let entityPreview: any = null;
      if (r.entity_type === 'message') {
        entityPreview = db
          .prepare(`SELECT m.id, m.content, m.is_deleted, m.sender_id, p.display_name as sender_name FROM messages m JOIN profiles p ON p.user_id = m.sender_id WHERE m.id = ?`)
          .get(r.entity_id);
      } else if (r.entity_type === 'story') {
        entityPreview = db
          .prepare(`SELECT s.id, s.media_type, s.text_content, s.user_id, p.display_name FROM stories s JOIN profiles p ON p.user_id = s.user_id WHERE s.id = ?`)
          .get(r.entity_id);
      } else if (r.entity_type === 'user') {
        entityPreview = db
          .prepare(`SELECT u.id, u.username, u.status, p.display_name FROM users u JOIN profiles p ON p.user_id = u.id WHERE u.id = ?`)
          .get(r.entity_id);
      } else if (r.entity_type === 'community') {
        entityPreview = db.prepare(`SELECT id, name, description, owner_id FROM communities WHERE id = ?`).get(r.entity_id);
      } else if (r.entity_type === 'group') {
        entityPreview = db.prepare(`SELECT id, name, description, owner_id FROM group_messages WHERE id = ?`).get(r.entity_id);
      }

      return {
        ...r,
        context: JSON.parse(r.context_json || '{}'),
        entityPreview,
      };
    });

    res.json({ reports: hydrated });
  });

  router.post('/reports/:id/action', (req: AuthRequest, res: Response) => {
    const report = db.prepare(`SELECT * FROM reports WHERE id = ?`).get(req.params.id) as any;
    if (!report) return res.status(404).json({ error: 'Report not found.' });

    const action = sanitizeText(req.body.action, 32);
    const note = sanitizeText(req.body.note || '', 300);
    const now = Date.now();

    if (action === 'review') {
      db.prepare(`UPDATE reports SET status = 'REVIEWING', reviewed_by = ?, resolution_note = ?, updated_at = ? WHERE id = ?`)
        .run(req.user!.id, note, now, report.id);
    } else if (action === 'resolve' || action === 'dismiss') {
      const nextStatus = action === 'resolve' ? 'RESOLVED' : 'DISMISSED';
      db.prepare(`UPDATE reports SET status = ?, reviewed_by = ?, resolution_note = ?, updated_at = ? WHERE id = ?`)
        .run(nextStatus, req.user!.id, note, now, report.id);
      recordAudit(req.user!.id, `REPORT_${nextStatus}`, 'report', report.id, note || `Marked report ${nextStatus}`);
    } else if (action === 'remove_content') {
      if (report.entity_type === 'message') {
        db.prepare(`UPDATE messages SET is_deleted = 1, deleted_at = ?, updated_at = ? WHERE id = ?`).run(now, now, report.entity_id);
        const m = db.prepare(`SELECT scope_type, scope_id FROM messages WHERE id = ?`).get(report.entity_id) as any;
        if (m) hub.broadcastToScope(`${m.scope_type}:${m.scope_id}`, { type: 'message:deleted', messageId: report.entity_id });
      } else if (report.entity_type === 'story') {
        db.prepare(`DELETE FROM stories WHERE id = ?`).run(report.entity_id);
        hub.broadcastAll({ type: 'stories:refresh' });
      } else if (report.entity_type === 'community') {
        db.prepare(`DELETE FROM communities WHERE id = ?`).run(report.entity_id);
        hub.broadcastAll({ type: 'community:deleted', communityId: report.entity_id });
      }
      db.prepare(`UPDATE reports SET status = 'RESOLVED', reviewed_by = ?, resolution_note = ?, updated_at = ? WHERE id = ?`)
        .run(req.user!.id, note || 'Content removed by moderation', now, report.id);
      recordAudit(req.user!.id, 'REMOVE_REPORTED_CONTENT', report.entity_type, report.entity_id, note || 'Removed reported content', { reportId: report.id });
    } else if (action === 'warn_user') {
      let targetUserId = report.entity_id;
      if (report.entity_type === 'message') {
        const m = db.prepare(`SELECT sender_id FROM messages WHERE id = ?`).get(report.entity_id) as any;
        if (m) targetUserId = m.sender_id;
      } else if (report.entity_type === 'story') {
        const s = db.prepare(`SELECT user_id FROM stories WHERE id = ?`).get(report.entity_id) as any;
        if (s) targetUserId = s.user_id;
      }
      const nid = `notif-${crypto.randomUUID()}`;
      db.prepare(`INSERT INTO notifications (id, user_id, type, title, body, is_read, created_at) VALUES (?, ?, 'moderation', 'Moderation Notice', ?, 0, ?)`)
        .run(nid, targetUserId, note || 'Your recent activity was reviewed by platform moderation.', now);
      hub.sendToUser(targetUserId, { type: 'notification:new', id: nid });
      db.prepare(`UPDATE reports SET status = 'RESOLVED', reviewed_by = ?, resolution_note = ?, updated_at = ? WHERE id = ?`)
        .run(req.user!.id, note || 'User warned', now, report.id);
      recordAudit(req.user!.id, 'WARN_USER', 'user', targetUserId, note || 'Issued moderation warning', { reportId: report.id });
    }

    hub.pushAdminMetrics();
    res.json({ ok: true });
  });

  // Privileged Private Conversation Access (explicit, mandatory reason, immutable audit trail)
  router.get('/private-conversations', (_req: AuthRequest, res: Response) => {
    const dms = db
      .prepare(
        `SELECT d.id, d.last_message_at,
                u1.username as u1_name, p1.display_name as u1_display,
                u2.username as u2_name, p2.display_name as u2_display
         FROM direct_messages d
         JOIN users u1 ON u1.id = d.user1_id
         JOIN profiles p1 ON p1.user_id = d.user1_id
         JOIN users u2 ON u2.id = d.user2_id
         JOIN profiles p2 ON p2.user_id = d.user2_id
         ORDER BY d.last_message_at DESC LIMIT 50`
      )
      .all();

    const groups = db
      .prepare(
        `SELECT g.id, g.name, g.description, g.last_message_at,
                (SELECT COUNT(*) FROM group_members gm WHERE gm.group_id = g.id) as member_count
         FROM group_messages g
         ORDER BY g.last_message_at DESC LIMIT 50`
      )
      .all();

    res.json({ dms, groups });
  });

  router.post('/private-conversations/inspect', (req: AuthRequest, res: Response) => {
    const scopeType = req.body.scopeType === 'group' ? 'group' : req.body.scopeType === 'dm' ? 'dm' : '';
    const scopeId = sanitizeText(req.body.scopeId, 100);
    const reason = sanitizeText(req.body.reason, 400);

    if (!scopeType || !scopeId) {
      return res.status(400).json({ error: 'Conversation type and ID are required.' });
    }
    if (reason.length < 5) {
      return res.status(400).json({ error: 'An explicit moderation reason (5+ characters) is required for the audit log.' });
    }

    // Write immutable audit record BEFORE returning any private conversation data
    recordAudit(
      req.user!.id,
      'ADMIN_ACCESSED_PRIVATE_CONVERSATION',
      scopeType,
      scopeId,
      reason,
      { scopeType, scopeId }
    );

    const rows = db
      .prepare(`SELECT * FROM messages WHERE scope_type = ? AND scope_id = ? ORDER BY created_at DESC LIMIT 80`)
      .all(scopeType, scopeId) as any[];

    res.json({ messages: hydrateMessages(rows.reverse(), undefined, undefined, { includeDeletedForAdmin: true }) });
  });

  // Deleted Messages Audit & Retention Inspector
  router.post('/deleted-messages/inspect', (req: AuthRequest, res: Response) => {
    const reason = sanitizeText(req.body.reason, 400);
    const filter = ['deleted_only', 'all'].includes(req.body.filter) ? req.body.filter : 'deleted_only';
    if (reason.length < 5) {
      return res.status(400).json({ error: 'An explicit moderation reason (5+ characters) is required for the audit log.' });
    }

    recordAudit(req.user!.id, 'ADMIN_INSPECTED_DELETED_MESSAGES', 'message', filter, reason, { filter });

    const rows = db
      .prepare(
        filter === 'deleted_only'
          ? `SELECT * FROM messages WHERE is_deleted = 1 ORDER BY COALESCE(deleted_at, updated_at) DESC LIMIT 80`
          : `SELECT * FROM messages ORDER BY created_at DESC LIMIT 80`
      )
      .all() as any[];

    res.json({ messages: hydrateMessages(rows, undefined, undefined, { includeDeletedForAdmin: true }) });
  });

  // Private Media Inspector (DM & Group attachments + GIFs with mandatory audit log)
  router.post('/private-media/inspect', (req: AuthRequest, res: Response) => {
    const reason = sanitizeText(req.body.reason, 400);
    const scopeFilter = ['all', 'dm', 'group'].includes(req.body.scopeFilter) ? req.body.scopeFilter : 'all';
    if (reason.length < 5) {
      return res.status(400).json({ error: 'An explicit moderation reason (5+ characters) is required for private media inspection.' });
    }

    recordAudit(req.user!.id, 'ADMIN_INSPECTED_PRIVATE_MEDIA', 'media', scopeFilter, reason, { scopeFilter });

    const scopeSql = scopeFilter === 'all' ? `m.scope_type IN ('dm', 'group')` : `m.scope_type = ?`;
    const params = scopeFilter === 'all' ? [] : [scopeFilter];

    const attachmentRows = db
      .prepare(
        `SELECT ma.id, ma.file_url, ma.file_name, ma.mime_type, ma.size_bytes, ma.created_at,
                m.id as message_id, m.scope_type, m.scope_id, m.content, m.is_deleted, m.deleted_at,
                u.username as sender_username, p.display_name as sender_name
         FROM message_attachments ma
         JOIN messages m ON m.id = ma.message_id
         JOIN users u ON u.id = m.sender_id
         JOIN profiles p ON p.user_id = m.sender_id
         WHERE ${scopeSql}
         ORDER BY ma.created_at DESC LIMIT 80`
      )
      .all(...params) as any[];

    const gifRows = db
      .prepare(
        `SELECT m.id as message_id, m.gif_url as file_url, m.scope_type, m.scope_id, m.content, m.is_deleted, m.deleted_at, m.created_at,
                u.username as sender_username, p.display_name as sender_name
         FROM messages m
         JOIN users u ON u.id = m.sender_id
         JOIN profiles p ON p.user_id = m.sender_id
         WHERE ${scopeSql} AND m.gif_url != ''
         ORDER BY m.created_at DESC LIMIT 40`
      )
      .all(...params) as any[];

    const items = [
      ...attachmentRows.map((a) => ({
        id: a.id,
        messageId: a.message_id,
        scopeType: a.scope_type,
        scopeId: a.scope_id,
        fileUrl: a.file_url,
        fileName: a.file_name,
        mimeType: a.mime_type,
        sizeBytes: a.size_bytes,
        senderUsername: a.sender_username,
        senderName: a.sender_name,
        contextText: a.content,
        isDeleted: Boolean(a.is_deleted),
        deletedAt: a.deleted_at,
        createdAt: a.created_at,
      })),
      ...gifRows.map((g) => ({
        id: `gif-${g.message_id}`,
        messageId: g.message_id,
        scopeType: g.scope_type,
        scopeId: g.scope_id,
        fileUrl: g.file_url,
        fileName: 'GIF / Sticker',
        mimeType: 'image/gif',
        sizeBytes: 0,
        senderUsername: g.sender_username,
        senderName: g.sender_name,
        contextText: g.content,
        isDeleted: Boolean(g.is_deleted),
        deletedAt: g.deleted_at,
        createdAt: g.created_at,
      })),
    ].sort((a, b) => b.createdAt - a.createdAt);

    res.json({ media: items });
  });

  // Retention Configuration & Optional Purge
  router.post('/retention', (req: AuthRequest, res: Response) => {
    const days = Math.min(365, Math.max(1, Number(req.body.deletedMessageRetentionDays ?? 30)));
    const purgeExpired = Boolean(req.body.purgeExpired);
    const now = Date.now();
    const state = { deletedMessageRetentionDays: days };
    db.prepare(`INSERT OR REPLACE INTO global_state (key, value_json, updated_at) VALUES ('retention', ?, ?)`)
      .run(JSON.stringify(state), now);

    let purgedCount = 0;
    if (purgeExpired) {
      const cutoff = now - days * 86400_000;
      const info = db.prepare(`DELETE FROM messages WHERE is_deleted = 1 AND COALESCE(deleted_at, updated_at) < ?`).run(cutoff);
      purgedCount = info.changes;
    }

    recordAudit(req.user!.id, 'UPDATE_RETENTION_POLICY', 'retention', 'global', `Set deleted-message retention to ${days} days${purgeExpired ? ` (purged ${purgedCount})` : ''}`, { ...state, purgedCount });
    res.json({ retention: state, purgedCount });
  });

  // Global Atmosphere / World Storm Control
  router.post('/atmosphere', (req: AuthRequest, res: Response) => {
    const auroraActivity = Math.min(100, Math.max(0, Number(req.body.auroraActivity ?? 34)));
    const worldStormActive = Boolean(req.body.worldStormActive);
    const state = { auroraActivity, worldStormActive };
    db.prepare(`INSERT OR REPLACE INTO global_state (key, value_json, updated_at) VALUES ('atmosphere', ?, ?)`)
      .run(JSON.stringify(state), Date.now());

    recordAudit(
      req.user!.id,
      worldStormActive ? 'TRIGGER_WORLD_STORM' : 'UPDATE_GLOBAL_ATMOSPHERE',
      'atmosphere',
      'global',
      `Set aurora activity to ${auroraActivity}% and World Storm to ${worldStormActive ? 'ACTIVE' : 'OFF'}`,
      state
    );

    hub.broadcastAll({ type: 'atmosphere:update', atmosphere: state });
    res.json({ atmosphere: state });
  });

  // Immutable Audit Logs (read-only)
  router.get('/audit-logs', (_req: AuthRequest, res: Response) => {
    const logs = db
      .prepare(
        `SELECT a.*, u.username as admin_username, p.display_name as admin_name
         FROM admin_actions a
         JOIN users u ON u.id = a.admin_id
         JOIN profiles p ON p.user_id = a.admin_id
         ORDER BY a.created_at DESC LIMIT 120`
      )
      .all();
    res.json({ logs });
  });

  return router;
}
