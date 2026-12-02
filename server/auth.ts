import express from 'express';
import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import { db } from './db.ts';
import {
  hashPassword,
  verifyPassword,
  hashToken,
  generateToken,
  sanitizeText,
  validateColor,
  parseDeviceLabel,
  rateLimit,
  isSafeMediaUrl,
} from './security.ts';

export interface AuthUser {
  id: string;
  username: string;
  role: 'user' | 'admin';
  status: 'active' | 'suspended' | 'disabled';
  presence: 'online' | 'idle' | 'dnd' | 'offline' | 'invisible';
  onboardingCompleted: boolean;
  sessionId: string;
}

export interface AuthRequest extends Request {
  user?: AuthUser;
}

export const DESIGNATED_ADMIN_USERNAME = 'spirituallymongolian';
const SESSION_COOKIE_NAME = 'aurora_session';
const SESSION_TTL_MS = 86400000 * 14;

export function parseCookies(cookieHeader: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

export function setSessionCookie(res: Response, rawToken: string) {
  const maxAge = Math.floor(SESSION_TTL_MS / 1000);
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=${maxAge}`
  );
}

export function clearSessionCookie(res: Response) {
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=0`
  );
}

export function isSameOriginRequest(req: Request): boolean {
  const origin = req.headers.origin;
  if (!origin) return true;
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  if (!host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export function getSessionFromToken(rawToken: string): AuthUser | null {
  if (!rawToken) return null;
  const tokenHash = hashToken(rawToken);
  const now = Date.now();
  const row = db
    .prepare(
      `SELECT u.id, u.username, u.role, u.status, u.presence, u.onboarding_completed, s.id as session_id, s.expires_at, s.is_revoked
       FROM user_sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash) as any;

  if (!row || row.is_revoked || row.expires_at < now) return null;
  if (row.status !== 'active') return null;

  db.prepare(`UPDATE user_sessions SET last_active_at = ? WHERE id = ?`).run(now, row.session_id);
  db.prepare(`UPDATE users SET last_active_at = ? WHERE id = ?`).run(now, row.id);

  return {
    id: row.id,
    username: row.username,
    role: row.role,
    status: row.status,
    presence: row.presence,
    onboardingCompleted: Boolean(row.onboarding_completed),
    sessionId: row.session_id,
  };
}

export function getSessionFromCookieHeader(cookieHeader: string): AuthUser | null {
  const cookies = parseCookies(cookieHeader);
  const raw = cookies[SESSION_COOKIE_NAME];
  if (!raw) return null;
  return getSessionFromToken(raw);
}

export function requireAuth(req: AuthRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  let token = '';
  let usedCookie = false;

  if (header && header.startsWith('Bearer ')) {
    token = header.slice(7).trim();
  } else {
    const cookies = parseCookies(String(req.headers.cookie || ''));
    token = cookies[SESSION_COOKIE_NAME] || '';
    usedCookie = Boolean(token);
  }

  if (!token) {
    return res.status(401).json({ error: 'Authentication required. Please sign in.' });
  }

  if (usedCookie && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase())) {
    const hasCustomHeader = req.headers['x-requested-with'] === 'AURORA-NEXUS';
    if (!hasCustomHeader || !isSameOriginRequest(req)) {
      return res.status(403).json({ error: 'Cross-site request validation failed.' });
    }
  }

  const user = getSessionFromToken(token);
  if (!user) {
    return res.status(401).json({ error: 'Session expired or revoked. Please sign in again.' });
  }
  req.user = user;
  next();
}

export function requireAdmin(req: AuthRequest, res: Response, next: NextFunction) {
  requireAuth(req, res, () => {
    if (
      !req.user ||
      req.user.role !== 'admin' ||
      req.user.username.toLowerCase() !== DESIGNATED_ADMIN_USERNAME
    ) {
      return res.status(403).json({ error: 'Administrator privileges required.' });
    }
    next();
  });
}

export function getMusicProfileForUser(userId: string) {
  let mp = db.prepare(`SELECT * FROM music_profiles WHERE user_id = ?`).get(userId) as any;
  if (!mp) {
    const now = Date.now();
    db.prepare(`INSERT OR IGNORE INTO music_profiles (user_id, is_public, show_presence, currently_playing_track_id, updated_at) VALUES (?, 1, 1, NULL, ?)`).run(userId, now);
    mp = db.prepare(`SELECT * FROM music_profiles WHERE user_id = ?`).get(userId) as any;
  }
  const tracks = db.prepare(`SELECT * FROM music_tracks WHERE user_id = ? ORDER BY position ASC, created_at ASC`).all(userId) as any[];
  return {
    isPublic: Boolean(mp?.is_public ?? 1),
    showPresence: Boolean(mp?.show_presence ?? 1),
    currentlyPlayingTrackId: mp?.currently_playing_track_id || null,
    tracks: tracks.map((t) => ({
      id: t.id,
      position: t.position,
      title: t.title,
      artist: t.artist,
      audioUrl: t.audio_url,
      durationSec: t.duration_sec,
      rightsConfirmed: Boolean(t.rights_confirmed),
      createdAt: t.created_at,
    })),
  };
}

export function createUserHydratedPayload(userId: string) {
  const user = db
    .prepare(`SELECT id, username, role, status, presence, onboarding_completed, created_at, last_active_at FROM users WHERE id = ?`)
    .get(userId) as any;
  const profile = db.prepare(`SELECT user_id, display_name, avatar_url, bio, accent_color, profile_effect, music_title, music_artist, show_music, current_activity, show_activity FROM profiles WHERE user_id = ?`).get(userId) as any;
  const preferences = db.prepare(`SELECT * FROM user_preferences WHERE user_id = ?`).get(userId) as any;
  const weather = db.prepare(`SELECT * FROM weather_preferences WHERE user_id = ?`).get(userId) as any;
  const musicProfile = getMusicProfileForUser(userId);
  return { user, profile, preferences, weather, musicProfile };
}

// Per-username login attempt throttle
const usernameAttempts = new Map<string, number[]>();
function checkUsernameThrottle(username: string): boolean {
  const key = username.toLowerCase();
  const now = Date.now();
  const recent = (usernameAttempts.get(key) || []).filter((t) => now - t < 60_000);
  if (recent.length >= 10) return false;
  recent.push(now);
  usernameAttempts.set(key, recent);
  return true;
}

export function createAuthRouter(onSessionRevoked: (sessionIds: string[]) => void) {
  const router = express.Router();

  // Simple Username + Password Registration
  router.post('/register', rateLimit(15, 60_000), (req: Request, res: Response) => {
    const rawUsername = typeof req.body.username === 'string' ? req.body.username.trim() : '';
    const username = sanitizeText(rawUsername, 32).replace(/[^a-zA-Z0-9_.-]/g, '');
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    const confirmPassword =
      req.body.confirmPassword !== undefined
        ? typeof req.body.confirmPassword === 'string'
          ? req.body.confirmPassword
          : ''
        : password;

    if (username.length < 3 || username !== rawUsername) {
      return res.status(400).json({ error: 'Username must be 3–32 characters using letters, numbers, _, ., or -.' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters long.' });
    }
    if (password !== confirmPassword) {
      return res.status(400).json({ error: 'Passwords do not match.' });
    }

    const existing = db.prepare(`SELECT id FROM users WHERE LOWER(username) = LOWER(?)`).get(username);
    if (existing) {
      return res.status(409).json({ error: 'That username is already taken. Please choose another.' });
    }

    const now = Date.now();
    const userId = `u-${crypto.randomUUID()}`;
    const passwordHash = hashPassword(password);
    const assignedRole = username.toLowerCase() === DESIGNATED_ADMIN_USERNAME ? 'admin' : 'user';

    const tx = db.transaction(() => {
      db.prepare(`
        INSERT INTO users (id, username, email, password_hash, recovery_code_hash, role, status, presence, onboarding_completed, created_at, last_active_at)
        VALUES (?, ?, '', ?, '', ?, 'active', 'online', 0, ?, ?)
      `).run(userId, username, passwordHash, assignedRole, now, now);

      db.prepare(`
        INSERT INTO profiles (user_id, display_name, avatar_url, personality, bio, accent_color, profile_effect, current_activity, show_activity)
        VALUES (?, ?, '/src/assets/images/avatar_voyager.jpg', '', 'Resident in AURORA//NEXUS', '#34d399', 'aurora_shimmer', 'Online in AURORA//NEXUS', 1)
      `).run(userId, username);

      db.prepare(`INSERT INTO user_preferences (user_id, theme) VALUES (?, 'deep_night')`).run(userId);
      db.prepare(`INSERT INTO weather_preferences (user_id, location_enabled, fallback_condition, last_condition, last_updated_at) VALUES (?, 0, 'clear_night', 'clear_night', ?)`)
        .run(userId, now);
      db.prepare(`INSERT INTO music_profiles (user_id, is_public, show_presence, currently_playing_track_id, updated_at) VALUES (?, 1, 1, NULL, ?)`)
        .run(userId, now);

      for (const commId of ['comm-aether-observatory', 'comm-horizon-lab']) {
        const comm = db.prepare(`SELECT id FROM communities WHERE id = ?`).get(commId);
        if (comm) {
          const role = db.prepare(`SELECT id FROM community_roles WHERE community_id = ? AND position = 0 LIMIT 1`).get(commId) as any;
          db.prepare(`INSERT OR IGNORE INTO community_members (id, community_id, user_id, role_id, is_moderator, nickname, joined_at) VALUES (?, ?, ?, ?, 0, '', ?)`)
            .run(`cm-${crypto.randomUUID()}`, commId, userId, role?.id || null, now);
        }
      }

      db.prepare(`
        INSERT INTO notifications (id, user_id, type, title, body, link_scope_type, link_scope_id, is_read, created_at)
        VALUES (?, ?, 'system', 'Welcome to AURORA//NEXUS', 'Your night sanctuary is ready. Customize your look, audio, and music anytime.', 'channel', 'ch-aether-general', 0, ?)
      `).run(`notif-${crypto.randomUUID()}`, userId, now);
    });

    tx();

    const token = generateToken();
    const sessionId = `sess-${crypto.randomUUID()}`;
    const ua = String(req.headers['user-agent'] || 'Unknown');
    db.prepare(`
      INSERT INTO user_sessions (id, user_id, token_hash, device_label, user_agent, ip_address, created_at, last_active_at, expires_at, is_revoked)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
    `).run(sessionId, userId, hashToken(token), parseDeviceLabel(ua), ua.slice(0, 240), req.ip || 'unknown', now, now, now + SESSION_TTL_MS);

    setSessionCookie(res, token);

    res.status(201).json({
      token,
      sessionId,
      ...createUserHydratedPayload(userId),
    });
  });

  // First-time Personalization Onboarding (runs immediately after registration)
  router.post('/onboarding', requireAuth, (req: AuthRequest, res: Response) => {
    const userId = req.user!.id;
    const b = req.body || {};

    if (!b.skip) {
      const displayName = sanitizeText(b.displayName, 48) || req.user!.username;
      const rawAvatar = typeof b.avatarUrl === 'string' ? b.avatarUrl.trim() : '';
      const isSafeDataImg = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(rawAvatar) && rawAvatar.length <= 450_000;
      const avatarUrl =
        isSafeDataImg || (rawAvatar && isSafeMediaUrl(rawAvatar))
          ? rawAvatar
          : '/src/assets/images/avatar_voyager.jpg';
      const bio = sanitizeText(b.bio || 'Resident of AURORA//NEXUS', 400);
      const accentColor = validateColor(b.accentColor, '#34d399');
      const theme = ['deep_night', 'obsidian_eclipse', 'crimson_nebula', 'glacial_slate', 'violet_pulse'].includes(b.theme)
        ? b.theme
        : 'deep_night';
      const auroraIntensity = Math.min(100, Math.max(0, Number(b.auroraIntensity ?? 80)));
      const bgIntensity = Math.min(100, Math.max(0, Number(b.bgIntensity ?? 75)));
      const particleEffects = b.particleEffects === false ? 0 : 1;
      const animationIntensity = Math.min(100, Math.max(0, Number(b.animationIntensity ?? 80)));
      const weatherEffectsEnabled = b.weatherEffectsEnabled === false ? 0 : 1;
      const rainEffects = b.rainEffects === false ? 0 : 1;
      const thunderEffects = b.thunderEffects === false ? 0 : 1;
      const lightningEffects = b.lightningEffects === false ? 0 : 1;
      const ambienceEnabled = b.ambienceEnabled === false ? 0 : 1;
      const ambientVolume = Math.min(1, Math.max(0, Number(b.ambientVolume ?? 0.4)));
      const messageSound = sanitizeText(b.messageSound || 'crystalline', 32);
      const notificationSound = sanitizeText(b.notificationSound || 'soft_bell', 32);
      const ambientSound = sanitizeText(b.ambientSound || 'cosmic_rain', 32);
      const dmPrivacy = ['everyone', 'friends', 'none'].includes(b.dmPrivacy) ? b.dmPrivacy : 'everyone';
      const callPrivacy = ['everyone', 'friends', 'none'].includes(b.callPrivacy) ? b.callPrivacy : 'everyone';
      const locationEnabled = b.locationEnabled ? 1 : 0;
      const fallbackCondition = ['clear_night', 'cloudy', 'rain', 'heavy_rain', 'thunderstorm', 'snow'].includes(b.fallbackCondition)
        ? b.fallbackCondition
        : 'clear_night';

      db.prepare(`
        UPDATE profiles SET display_name = ?, avatar_url = ?, personality = '', bio = ?, accent_color = ? WHERE user_id = ?
      `).run(displayName, avatarUrl, bio, accentColor, userId);

      db.prepare(`
        UPDATE user_preferences SET
          theme = ?, aurora_intensity = ?, bg_intensity = ?, particle_effects = ?, animation_intensity = ?,
          weather_effects_enabled = ?, rain_effects = ?, thunder_effects = ?, lightning_effects = ?, ambience_enabled = ?,
          ambient_volume = ?, message_sound = ?, notification_sound = ?, ambient_sound = ?,
          dm_privacy = ?, call_privacy = ?
        WHERE user_id = ?
      `).run(
        theme, auroraIntensity, bgIntensity, particleEffects, animationIntensity,
        weatherEffectsEnabled, rainEffects, thunderEffects, lightningEffects, ambienceEnabled,
        ambientVolume, messageSound, notificationSound, ambientSound,
        dmPrivacy, callPrivacy, userId
      );

      db.prepare(`
        UPDATE weather_preferences SET location_enabled = ?, fallback_condition = ?, last_condition = ?, last_updated_at = ? WHERE user_id = ?
      `).run(locationEnabled, fallbackCondition, fallbackCondition, Date.now(), userId);

      const musicPublic =
        b.musicPublic !== undefined
          ? b.musicPublic === false ? 0 : 1
          : b.musicProfile?.isPublic === false ? 0 : 1;
      const musicPresence =
        b.musicPresence !== undefined
          ? b.musicPresence === false ? 0 : 1
          : b.musicProfile?.showPresence === false ? 0 : 1;

      const incomingTracks: Array<{ title: string; artist?: string; audioUrl: string; durationSec?: number }> = [];
      if (b.starterTrack && typeof b.starterTrack === 'object' && b.starterTrack.title && b.starterTrack.audioUrl) {
        incomingTracks.push(b.starterTrack);
      } else if (Array.isArray(b.musicProfile?.tracks)) {
        for (const item of b.musicProfile.tracks.slice(0, 5)) {
          if (item && typeof item === 'object' && item.title && item.audioUrl) {
            incomingTracks.push(item);
          }
        }
      }

      const nowMs = Date.now();
      let firstTrackId: string | null = null;
      const existingTrackCount = (db.prepare(`SELECT COUNT(*) as c FROM music_tracks WHERE user_id = ?`).get(userId) as any)?.c || 0;
      let pos = existingTrackCount;

      for (const item of incomingTracks) {
        if (pos >= 5) break;
        const trackUrl = sanitizeText(item.audioUrl, 240);
        const isSynth = /^synth:\/\/(aurora_drift|obsidian_pulse|starlight_echo|midnight_horizon|solar_wind)$/.test(trackUrl);
        if (isSynth || isSafeMediaUrl(trackUrl)) {
          const trkId = `trk-${crypto.randomUUID()}`;
          db.prepare(
            `INSERT INTO music_tracks (id, user_id, position, title, artist, audio_url, duration_sec, rights_confirmed, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`
          ).run(
            trkId,
            userId,
            pos,
            sanitizeText(item.title, 80),
            sanitizeText(item.artist || 'AURORA//NEXUS Ambient', 80),
            trackUrl,
            Math.max(1, Math.min(3600, Number(item.durationSec || 180))),
            nowMs
          );
          if (!firstTrackId) firstTrackId = trkId;
          pos += 1;
        }
      }

      db.prepare(
        `UPDATE music_profiles SET currently_playing_track_id = COALESCE(?, currently_playing_track_id), is_public = ?, show_presence = ?, updated_at = ? WHERE user_id = ?`
      ).run(firstTrackId, musicPublic, musicPresence, nowMs, userId);
    }

    db.prepare(`UPDATE users SET onboarding_completed = 1 WHERE id = ?`).run(userId);
    res.json({
      sessionId: req.user!.sessionId,
      ...createUserHydratedPayload(userId),
    });
  });

  // Simple Username + Password Login
  router.post('/login', rateLimit(20, 60_000), (req: Request, res: Response) => {
    const username = sanitizeText(req.body.username || req.body.identifier, 64);
    const password = typeof req.body.password === 'string' ? req.body.password : '';

    if (!username || !password) {
      return res.status(400).json({ error: 'Username and password are required.' });
    }

    if (!checkUsernameThrottle(username)) {
      return res.status(429).json({ error: 'Too many login attempts for this account. Wait a minute and try again.' });
    }

    const row = db
      .prepare(`SELECT * FROM users WHERE LOWER(username) = LOWER(?) AND is_bot = 0`)
      .get(username) as any;

    if (!row || !verifyPassword(password, row.password_hash)) {
      return res.status(401).json({ error: 'Incorrect username or password.' });
    }

    if (row.status === 'suspended') {
      return res.status(403).json({ error: 'This account is currently suspended by moderation.' });
    }
    if (row.status === 'disabled') {
      return res.status(403).json({ error: 'This account has been disabled.' });
    }

    const now = Date.now();
    const expectedRole = row.username.toLowerCase() === DESIGNATED_ADMIN_USERNAME ? 'admin' : 'user';
    if (row.role !== expectedRole) {
      db.prepare(`UPDATE users SET role = ? WHERE id = ?`).run(expectedRole, row.id);
    }

    const token = generateToken();
    const sessionId = `sess-${crypto.randomUUID()}`;
    const ua = String(req.headers['user-agent'] || 'Unknown');

    db.prepare(`
      INSERT INTO user_sessions (id, user_id, token_hash, device_label, user_agent, ip_address, created_at, last_active_at, expires_at, is_revoked)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
    `).run(sessionId, row.id, hashToken(token), parseDeviceLabel(ua), ua.slice(0, 240), req.ip || 'unknown', now, now, now + SESSION_TTL_MS);

    if (row.presence === 'offline') {
      db.prepare(`UPDATE users SET presence = 'online', last_active_at = ? WHERE id = ?`).run(now, row.id);
    }

    setSessionCookie(res, token);

    res.json({
      token,
      sessionId,
      ...createUserHydratedPayload(row.id),
    });
  });

  // Administrator-Assisted Password Recovery: Step 1 (Submit Reset Request)
  router.post('/recovery-request', rateLimit(8, 60_000), (req: Request, res: Response) => {
    const username = sanitizeText(req.body.username || req.body.identifier, 64);
    const note = sanitizeText(req.body.note || '', 300);
    if (!username || username.length < 3) {
      return res.status(400).json({ error: 'Please enter your username.' });
    }

    const user = db.prepare(`SELECT id, username FROM users WHERE LOWER(username) = LOWER(?) AND is_bot = 0`).get(username) as any;
    if (user) {
      const existingPending = db
        .prepare(`SELECT id FROM password_reset_requests WHERE user_id = ? AND status = 'PENDING'`)
        .get(user.id) as any;
      const now = Date.now();
      if (!existingPending) {
        db.prepare(`
          INSERT INTO password_reset_requests (id, user_id, username, note, status, created_at, updated_at)
          VALUES (?, ?, ?, ?, 'PENDING', ?, ?)
        `).run(`prr-${crypto.randomUUID()}`, user.id, user.username, note, now, now);
      } else if (note) {
        db.prepare(`UPDATE password_reset_requests SET note = ?, updated_at = ? WHERE id = ?`).run(note, now, existingPending.id);
      }
    }

    res.json({
      ok: true,
      message: 'If that username exists, an administrator has received your password reset request and can issue a one-time reset code.',
    });
  });

  // Administrator-Assisted Password Recovery: Step 2 (Redeem Admin-Issued One-Time Code)
  router.post('/recover', rateLimit(10, 60_000), (req: Request, res: Response) => {
    const username = sanitizeText(req.body.username || req.body.identifier, 64);
    const recoveryCode = sanitizeText(req.body.recoveryCode, 64).toUpperCase();
    const newPassword = typeof req.body.newPassword === 'string' ? req.body.newPassword : '';
    const confirmPassword =
      req.body.confirmPassword !== undefined
        ? typeof req.body.confirmPassword === 'string'
          ? req.body.confirmPassword
          : ''
        : newPassword;

    if (!username || !recoveryCode || newPassword.length < 6) {
      return res.status(400).json({ error: 'Username, admin reset code, and new password (6+ chars) are required.' });
    }
    if (newPassword !== confirmPassword) {
      return res.status(400).json({ error: 'New passwords do not match.' });
    }

    const row = db
      .prepare(`SELECT * FROM users WHERE LOWER(username) = LOWER(?) AND is_bot = 0`)
      .get(username) as any;

    const now = Date.now();
    const expired = row?.recovery_code_expires_at && row.recovery_code_expires_at < now;
    if (!row || !row.recovery_code_hash || expired || !verifyPassword(recoveryCode, row.recovery_code_hash)) {
      return res.status(401).json({ error: 'Invalid or expired reset code. Request a new code from an administrator.' });
    }

    const newPasswordHash = hashPassword(newPassword);
    const activeSessions = db.prepare(`SELECT id FROM user_sessions WHERE user_id = ? AND is_revoked = 0`).all(row.id) as any[];

    db.prepare(`UPDATE users SET password_hash = ?, recovery_code_hash = '', recovery_code_expires_at = NULL WHERE id = ?`)
      .run(newPasswordHash, row.id);
    db.prepare(`UPDATE user_sessions SET is_revoked = 1 WHERE user_id = ?`).run(row.id);
    db.prepare(`UPDATE password_reset_requests SET status = 'COMPLETED', updated_at = ? WHERE user_id = ? AND status IN ('PENDING', 'CODE_ISSUED')`)
      .run(now, row.id);

    onSessionRevoked(activeSessions.map((s) => s.id));

    res.json({
      ok: true,
      message: 'Your password has been updated and prior sessions were signed out. You can now log in with your new password.',
    });
  });

  router.post('/logout', requireAuth, (req: AuthRequest, res: Response) => {
    const sid = req.user!.sessionId;
    db.prepare(`UPDATE user_sessions SET is_revoked = 1 WHERE id = ?`).run(sid);
    onSessionRevoked([sid]);
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  router.get('/me', requireAuth, (req: AuthRequest, res: Response) => {
    res.json({
      sessionId: req.user!.sessionId,
      ...createUserHydratedPayload(req.user!.id),
    });
  });

  router.get('/sessions', requireAuth, (req: AuthRequest, res: Response) => {
    const rows = db
      .prepare(`SELECT id, device_label, ip_address, created_at, last_active_at, expires_at FROM user_sessions WHERE user_id = ? AND is_revoked = 0 ORDER BY last_active_at DESC`)
      .all(req.user!.id) as any[];
    res.json({
      sessions: rows.map((r) => ({
        ...r,
        isCurrent: r.id === req.user!.sessionId,
      })),
    });
  });

  router.delete('/sessions/others', requireAuth, (req: AuthRequest, res: Response) => {
    const others = db
      .prepare(`SELECT id FROM user_sessions WHERE user_id = ? AND id != ? AND is_revoked = 0`)
      .all(req.user!.id, req.user!.sessionId) as any[];
    db.prepare(`UPDATE user_sessions SET is_revoked = 1 WHERE user_id = ? AND id != ?`).run(req.user!.id, req.user!.sessionId);
    onSessionRevoked(others.map((o) => o.id));
    res.json({ revokedCount: others.length });
  });

  router.delete('/sessions/:id', requireAuth, (req: AuthRequest, res: Response) => {
    const sid = sanitizeText(req.params.id, 100);
    const session = db.prepare(`SELECT id FROM user_sessions WHERE id = ? AND user_id = ?`).get(sid, req.user!.id) as any;
    if (!session) {
      return res.status(404).json({ error: 'Session not found.' });
    }
    db.prepare(`UPDATE user_sessions SET is_revoked = 1 WHERE id = ?`).run(sid);
    onSessionRevoked([sid]);
    res.json({ ok: true });
  });

  router.get('/admin-status', requireAuth, (req: AuthRequest, res: Response) => {
    const isDesignated = req.user!.username.toLowerCase() === DESIGNATED_ADMIN_USERNAME;
    const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
    const claimedRow = db.prepare(`SELECT value_json FROM global_state WHERE key = 'admin_passcode_hash'`).get() as any;
    const isClaimed = Boolean(envPasscode || claimedRow);
    res.json({
      isAdmin: req.user!.role === 'admin' && isDesignated,
      isConfigured: isClaimed,
      needsFirstRunClaim: !isClaimed && isDesignated,
    });
  });

  router.post('/admin-claim', requireAuth, rateLimit(10, 60_000), (req: AuthRequest, res: Response) => {
    if (req.user!.username.toLowerCase() !== DESIGNATED_ADMIN_USERNAME) {
      return res.status(403).json({ error: 'Administrator access is restricted to the designated administrator.' });
    }
    const passcode = typeof req.body.passcode === 'string' ? req.body.passcode.trim() : '';
    const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
    const claimedRow = db.prepare(`SELECT value_json FROM global_state WHERE key = 'admin_passcode_hash'`).get() as any;

    if (passcode.length < 6) {
      return res.status(400).json({ error: 'Administrator passcode must be at least 6 characters.' });
    }

    const now = Date.now();

    if (envPasscode) {
      const a = Buffer.from(passcode);
      const b = Buffer.from(envPasscode);
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        return res.status(403).json({ error: 'Invalid administrator passcode.' });
      }
    } else if (claimedRow) {
      const parsed = JSON.parse(claimedRow.value_json);
      if (!verifyPassword(passcode, parsed.hash)) {
        return res.status(403).json({ error: 'Invalid administrator passcode.' });
      }
    } else {
      const hash = hashPassword(passcode);
      const info = db
        .prepare(`INSERT OR IGNORE INTO global_state (key, value_json, updated_at) VALUES ('admin_passcode_hash', ?, ?)`)
        .run(JSON.stringify({ hash, claimedBy: req.user!.id }), now);
      if (info.changes === 0) {
        const existingClaim = db.prepare(`SELECT value_json FROM global_state WHERE key = 'admin_passcode_hash'`).get() as any;
        const parsed = existingClaim ? JSON.parse(existingClaim.value_json) : null;
        if (!parsed || !verifyPassword(passcode, parsed.hash)) {
          return res.status(403).json({ error: 'Administrator passcode has already been claimed.' });
        }
      }
    }

    db.prepare(`UPDATE users SET role = 'admin' WHERE id = ?`).run(req.user!.id);
    db.prepare(`
      INSERT INTO admin_actions (id, admin_id, action_type, target_type, target_id, reason, metadata_json, created_at)
      VALUES (?, ?, 'ADMIN_ELEVATION', 'user', ?, 'Verified administrator access', '{}', ?)
    `).run(`act-${crypto.randomUUID()}`, req.user!.id, req.user!.id, now);

    res.json({
      ok: true,
      ...createUserHydratedPayload(req.user!.id),
    });
  });

  return router;
}
