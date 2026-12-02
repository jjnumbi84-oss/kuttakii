import express from 'express';
import crypto from 'crypto';
import type { Response } from 'express';
import { db } from '../db.ts';
import { requireAuth, createUserHydratedPayload, getMusicProfileForUser, type AuthRequest } from '../auth.ts';
import { sanitizeText, validateColor, uploadMiddleware, isSafeMediaUrl, rateLimit } from '../security.ts';
import type { RealtimeHub } from '../realtime.ts';

function isSafeMusicUrl(url: string): boolean {
  if (!url) return false;
  if (/^synth:\/\/(aurora_drift|obsidian_pulse|starlight_echo|midnight_horizon|solar_wind)$/.test(url)) return true;
  return isSafeMediaUrl(url);
}

function mapWmoToCondition(code: number, precip: number, cloud: number): string {
  if (code >= 95) return 'thunderstorm';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if (code === 65 || code === 82 || precip > 4) return 'heavy_rain';
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 81) || precip > 0.2) return 'rain';
  if (code === 2 || code === 3 || code === 45 || code === 48 || cloud > 60) return 'cloudy';
  return 'clear_night';
}

const BUILTIN_STICKERS = [
  { id: 'stk-aurora-wave', title: 'Aurora Wave', preview: 'aurora_wave', url: 'sticker://aurora_wave' },
  { id: 'stk-midnight-rain', title: 'Midnight Rain', preview: 'midnight_rain', url: 'sticker://midnight_rain' },
  { id: 'stk-thunder-pulse', title: 'Thunderstorm', preview: 'thunder_pulse', url: 'sticker://thunder_pulse' },
  { id: 'stk-snow-drift', title: 'Cryo Snow', preview: 'snow_drift', url: 'sticker://snow_drift' },
  { id: 'stk-starlight', title: 'Starlight Greet', preview: 'starlight', url: 'sticker://starlight' },
  { id: 'stk-coffee-night', title: 'Late Night Brew', preview: 'coffee_night', url: 'sticker://coffee_night' },
];

export function createProfileAndSocialRouter(hub: RealtimeHub) {
  const router = express.Router();

  // Secure file upload
  router.post('/upload', requireAuth, rateLimit(30, 60_000), (req: AuthRequest, res: Response) => {
    uploadMiddleware.single('file')(req, res, (err: any) => {
      if (err) {
        return res.status(400).json({ error: err.message || 'File upload failed.' });
      }
      if (!req.file) {
        return res.status(400).json({ error: 'No file selected.' });
      }
      res.status(201).json({
        fileUrl: `/uploads/${req.file.filename}`,
        fileName: sanitizeText(req.file.originalname, 120),
        mimeType: req.file.mimetype,
        sizeBytes: req.file.size,
      });
    });
  });

  // Update Profile & Preferences
  router.put('/profile', requireAuth, (req: AuthRequest, res: Response) => {
    const userId = req.user!.id;
    const b = req.body;

    if (b.username) {
      const cleanUser = sanitizeText(b.username, 32).replace(/[^a-zA-Z0-9_.-]/g, '');
      if (cleanUser.length >= 3) {
        const clash = db.prepare(`SELECT id FROM users WHERE username = ? AND id != ?`).get(cleanUser, userId);
        if (clash) return res.status(409).json({ error: 'Username already taken.' });
        db.prepare(`UPDATE users SET username = ? WHERE id = ?`).run(cleanUser, userId);
      }
    }

    if (b.presence && ['online', 'idle', 'dnd', 'offline', 'invisible'].includes(b.presence)) {
      if (b.presence === 'invisible' && req.user!.role !== 'admin') {
        return res.status(403).json({ error: 'Invisible administrative presence requires admin authorization.' });
      }
      db.prepare(`UPDATE users SET presence = ? WHERE id = ?`).run(b.presence, userId);
      hub.broadcastPresence(userId);
    }

    const currProf = db.prepare(`SELECT * FROM profiles WHERE user_id = ?`).get(userId) as any;
    const avatarUrl = b.avatar_url !== undefined ? sanitizeText(b.avatar_url, 500) : currProf.avatar_url;
    if (!isSafeMediaUrl(avatarUrl)) {
      return res.status(400).json({ error: 'Invalid avatar URL.' });
    }

    db.prepare(`
      UPDATE profiles SET
        display_name = ?,
        avatar_url = ?,
        personality = '',
        bio = ?,
        accent_color = ?,
        profile_effect = ?,
        current_activity = ?,
        show_activity = ?
      WHERE user_id = ?
    `).run(
      sanitizeText(b.display_name ?? currProf.display_name, 48) || currProf.display_name,
      avatarUrl,
      sanitizeText(b.bio ?? currProf.bio, 400),
      validateColor(b.accent_color, currProf.accent_color),
      sanitizeText(b.profile_effect ?? currProf.profile_effect, 40),
      sanitizeText(b.current_activity ?? currProf.current_activity, 80),
      b.show_activity !== undefined ? (b.show_activity ? 1 : 0) : currProf.show_activity,
      userId
    );

    if (b.preferences) {
      const currPref = db.prepare(`SELECT * FROM user_preferences WHERE user_id = ?`).get(userId) as any;
      const p = b.preferences;
      db.prepare(`
        UPDATE user_preferences SET
          theme = ?, bg_intensity = ?, aurora_intensity = ?,
          particle_effects = ?, animation_intensity = ?,
          weather_effects_enabled = ?, rain_effects = ?, thunder_effects = ?, lightning_effects = ?, ambience_enabled = ?,
          reduced_motion = ?, low_perf_mode = ?, text_size = ?, high_contrast = ?,
          master_volume = ?, ambient_volume = ?, message_volume = ?, notification_volume = ?,
          message_sound = ?, mention_sound = ?, call_sound = ?, notification_sound = ?, ambient_sound = ?,
          dm_privacy = ?, friend_req_privacy = ?, presence_privacy = ?, story_privacy = ?,
          mention_privacy = ?, call_privacy = ?
        WHERE user_id = ?
      `).run(
        sanitizeText(p.theme ?? currPref.theme, 32),
        Math.min(100, Math.max(0, Number(p.bg_intensity ?? currPref.bg_intensity))),
        Math.min(100, Math.max(0, Number(p.aurora_intensity ?? currPref.aurora_intensity))),
        p.particle_effects !== undefined ? (p.particle_effects ? 1 : 0) : (currPref.particle_effects ?? 1),
        Math.min(100, Math.max(0, Number(p.animation_intensity ?? currPref.animation_intensity ?? 80))),
        p.weather_effects_enabled !== undefined ? (p.weather_effects_enabled ? 1 : 0) : currPref.weather_effects_enabled,
        p.rain_effects !== undefined ? (p.rain_effects ? 1 : 0) : (currPref.rain_effects ?? 1),
        p.thunder_effects !== undefined ? (p.thunder_effects ? 1 : 0) : (currPref.thunder_effects ?? 1),
        p.lightning_effects !== undefined ? (p.lightning_effects ? 1 : 0) : (currPref.lightning_effects ?? 1),
        p.ambience_enabled !== undefined ? (p.ambience_enabled ? 1 : 0) : (currPref.ambience_enabled ?? 1),
        p.reduced_motion !== undefined ? (p.reduced_motion ? 1 : 0) : currPref.reduced_motion,
        p.low_perf_mode !== undefined ? (p.low_perf_mode ? 1 : 0) : currPref.low_perf_mode,
        ['sm', 'md', 'lg'].includes(p.text_size) ? p.text_size : currPref.text_size,
        p.high_contrast !== undefined ? (p.high_contrast ? 1 : 0) : currPref.high_contrast,
        Math.min(1, Math.max(0, Number(p.master_volume ?? currPref.master_volume))),
        Math.min(1, Math.max(0, Number(p.ambient_volume ?? currPref.ambient_volume))),
        Math.min(1, Math.max(0, Number(p.message_volume ?? currPref.message_volume))),
        Math.min(1, Math.max(0, Number(p.notification_volume ?? currPref.notification_volume))),
        sanitizeText(p.message_sound ?? currPref.message_sound, 32),
        sanitizeText(p.mention_sound ?? currPref.mention_sound, 32),
        sanitizeText(p.call_sound ?? currPref.call_sound, 32),
        sanitizeText(p.notification_sound ?? currPref.notification_sound, 32),
        sanitizeText(p.ambient_sound ?? currPref.ambient_sound ?? 'cosmic_rain', 32),
        ['everyone', 'friends', 'none'].includes(p.dm_privacy) ? p.dm_privacy : currPref.dm_privacy,
        ['everyone', 'none'].includes(p.friend_req_privacy) ? p.friend_req_privacy : currPref.friend_req_privacy,
        ['everyone', 'friends', 'nobody'].includes(p.presence_privacy) ? p.presence_privacy : currPref.presence_privacy,
        ['everyone', 'friends'].includes(p.story_privacy) ? p.story_privacy : currPref.story_privacy,
        ['everyone', 'friends'].includes(p.mention_privacy) ? p.mention_privacy : currPref.mention_privacy,
        ['everyone', 'friends', 'none'].includes(p.call_privacy) ? p.call_privacy : currPref.call_privacy,
        userId
      );
    }

    res.json(createUserHydratedPayload(userId));
  });

  // ================= MUSIC PROFILE (UP TO 5 FAVOURITE SONGS) =================
  router.get('/music', requireAuth, (req: AuthRequest, res: Response) => {
    res.json({ musicProfile: getMusicProfileForUser(req.user!.id) });
  });

  router.put('/music/profile', requireAuth, (req: AuthRequest, res: Response) => {
    const userId = req.user!.id;
    const curr = getMusicProfileForUser(userId);
    const isPublic = req.body.isPublic !== undefined ? (req.body.isPublic ? 1 : 0) : (curr.isPublic ? 1 : 0);
    const showPresence = req.body.showPresence !== undefined ? (req.body.showPresence ? 1 : 0) : (curr.showPresence ? 1 : 0);
    let currentlyPlayingTrackId =
      req.body.currentlyPlayingTrackId !== undefined
        ? req.body.currentlyPlayingTrackId
          ? sanitizeText(req.body.currentlyPlayingTrackId, 100)
          : null
        : curr.currentlyPlayingTrackId;

    if (currentlyPlayingTrackId) {
      const owns = db.prepare(`SELECT id FROM music_tracks WHERE id = ? AND user_id = ?`).get(currentlyPlayingTrackId, userId);
      if (!owns) currentlyPlayingTrackId = null;
    }

    db.prepare(`
      INSERT INTO music_profiles (user_id, is_public, show_presence, currently_playing_track_id, updated_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET
        is_public = excluded.is_public,
        show_presence = excluded.show_presence,
        currently_playing_track_id = excluded.currently_playing_track_id,
        updated_at = excluded.updated_at
    `).run(userId, isPublic, showPresence, currentlyPlayingTrackId, Date.now());

    res.json({ musicProfile: getMusicProfileForUser(userId) });
  });

  router.post('/music/tracks', requireAuth, (req: AuthRequest, res: Response) => {
    const userId = req.user!.id;
    const count = (db.prepare(`SELECT COUNT(*) as c FROM music_tracks WHERE user_id = ?`).get(userId) as any).c;
    if (count >= 5) {
      return res.status(400).json({ error: 'You can save up to 5 favourite tracks. Remove or replace one first.' });
    }
    if (!req.body.rightsConfirmed) {
      return res.status(400).json({ error: 'Please confirm you own or have rights to share this audio track.' });
    }

    const title = sanitizeText(req.body.title, 80);
    const artist = sanitizeText(req.body.artist || req.user!.username, 80);
    const audioUrl = sanitizeText(req.body.audioUrl, 500);
    const durationSec = Math.min(3600, Math.max(10, Number(req.body.durationSec || 180)));

    if (!title || !isSafeMusicUrl(audioUrl)) {
      return res.status(400).json({ error: 'Valid track title and audio file or preset track are required.' });
    }

    const id = `trk-${crypto.randomUUID()}`;
    const now = Date.now();
    db.prepare(`
      INSERT INTO music_tracks (id, user_id, position, title, artist, audio_url, duration_sec, rights_confirmed, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)
    `).run(id, userId, count, title, artist, audioUrl, durationSec, now);

    res.status(201).json({ musicProfile: getMusicProfileForUser(userId), trackId: id });
  });

  router.put('/music/tracks/reorder', requireAuth, (req: AuthRequest, res: Response) => {
    const userId = req.user!.id;
    const trackIds = Array.isArray(req.body.trackIds) ? req.body.trackIds.map((x: unknown) => sanitizeText(x, 100)) : [];
    const tx = db.transaction(() => {
      trackIds.forEach((tid: string, idx: number) => {
        db.prepare(`UPDATE music_tracks SET position = ? WHERE id = ? AND user_id = ?`).run(idx, tid, userId);
      });
    });
    tx();
    res.json({ musicProfile: getMusicProfileForUser(userId) });
  });

  router.put('/music/tracks/:id', requireAuth, (req: AuthRequest, res: Response) => {
    const userId = req.user!.id;
    const track = db.prepare(`SELECT * FROM music_tracks WHERE id = ? AND user_id = ?`).get(req.params.id, userId) as any;
    if (!track) return res.status(404).json({ error: 'Track not found.' });
    if (req.body.rightsConfirmed === false) {
      return res.status(400).json({ error: 'Copyright / permission confirmation is required.' });
    }

    const title = sanitizeText(req.body.title ?? track.title, 80);
    const artist = sanitizeText(req.body.artist ?? track.artist, 80);
    const audioUrl = req.body.audioUrl !== undefined ? sanitizeText(req.body.audioUrl, 500) : track.audio_url;
    const durationSec = Math.min(3600, Math.max(10, Number(req.body.durationSec ?? track.duration_sec)));
    if (!title || !isSafeMusicUrl(audioUrl)) {
      return res.status(400).json({ error: 'Valid track title and audio URL are required.' });
    }

    db.prepare(`UPDATE music_tracks SET title = ?, artist = ?, audio_url = ?, duration_sec = ?, rights_confirmed = 1 WHERE id = ? AND user_id = ?`)
      .run(title, artist, audioUrl, durationSec, track.id, userId);

    res.json({ musicProfile: getMusicProfileForUser(userId) });
  });

  router.delete('/music/tracks/:id', requireAuth, (req: AuthRequest, res: Response) => {
    const userId = req.user!.id;
    db.prepare(`DELETE FROM music_tracks WHERE id = ? AND user_id = ?`).run(req.params.id, userId);
    db.prepare(`UPDATE music_profiles SET currently_playing_track_id = NULL WHERE user_id = ? AND currently_playing_track_id = ?`)
      .run(userId, req.params.id);
    const remaining = db.prepare(`SELECT id FROM music_tracks WHERE user_id = ? ORDER BY position ASC`).all(userId) as any[];
    remaining.forEach((t, idx) => {
      db.prepare(`UPDATE music_tracks SET position = ? WHERE id = ?`).run(idx, t.id);
    });
    res.json({ musicProfile: getMusicProfileForUser(userId) });
  });

  // View any user's public/privacy-filtered profile card (includes active stories & music profile)
  router.get('/users/:id/card', requireAuth, (req: AuthRequest, res: Response) => {
    const targetId = sanitizeText(req.params.id, 100);
    const viewerId = req.user!.id;

    const u = db.prepare(`SELECT id, username, role, status, presence, created_at FROM users WHERE id = ?`).get(targetId) as any;
    const p = db.prepare(`SELECT * FROM profiles WHERE user_id = ?`).get(targetId) as any;
    const prefs = db.prepare(`SELECT presence_privacy, story_privacy FROM user_preferences WHERE user_id = ?`).get(targetId) as any;
    if (!u || !p) return res.status(404).json({ error: 'User not found.' });

    const friendship = db
      .prepare(`SELECT * FROM friendships WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)`)
      .get(viewerId, targetId, targetId, viewerId) as any;
    const isFriend = friendship?.status === 'accepted';
    const isBlocked = friendship?.status === 'blocked';

    let visiblePresence = hub.getEffectivePresence(targetId, req.user!.role === 'admin');
    if (viewerId !== targetId && req.user!.role !== 'admin') {
      if (prefs?.presence_privacy === 'nobody') visiblePresence = 'offline';
      else if (prefs?.presence_privacy === 'friends' && !isFriend) visiblePresence = 'offline';
    }

    const communities = db
      .prepare(
        `SELECT c.id, c.name, c.icon_url, c.accent_color, cm.nickname
         FROM community_members cm
         JOIN communities c ON c.id = cm.community_id
         WHERE cm.user_id = ?`
      )
      .all(targetId);

    const friendsCount = (
      db.prepare(`SELECT COUNT(*) as c FROM friendships WHERE (requester_id = ? OR addressee_id = ?) AND status = 'accepted'`).get(targetId, targetId) as any
    ).c;

    // Active 24h stories respecting privacy
    const now = Date.now();
    const canSeeStories =
      viewerId === targetId ||
      req.user!.role === 'admin' ||
      (!isBlocked && (prefs?.story_privacy !== 'friends' || isFriend));
    const stories = canSeeStories
      ? db
          .prepare(
            `SELECT id, media_type as mediaType, media_url as mediaUrl, text_content as textContent, bg_gradient as bgGradient, created_at as createdAt, expires_at as expiresAt
             FROM stories WHERE user_id = ? AND expires_at > ? ORDER BY created_at DESC`
          )
          .all(targetId, now)
      : [];

    // Music profile respecting public & presence flags
    const rawMusic = getMusicProfileForUser(targetId);
    const canSeeMusic = viewerId === targetId || req.user!.role === 'admin' || (!isBlocked && rawMusic.isPublic);
    const musicProfile = canSeeMusic
      ? {
          isPublic: rawMusic.isPublic,
          showPresence: rawMusic.showPresence,
          currentlyPlayingTrackId: rawMusic.showPresence || viewerId === targetId ? rawMusic.currentlyPlayingTrackId : null,
          tracks: rawMusic.tracks,
        }
      : { isPublic: false, showPresence: false, currentlyPlayingTrackId: null, tracks: [] };

    res.json({
      id: u.id,
      username: u.username,
      presence: visiblePresence,
      displayName: p.display_name,
      avatarUrl: p.avatar_url,
      bio: p.bio,
      accentColor: p.accent_color,
      profileEffect: p.profile_effect,
      activity: p.show_activity ? p.current_activity : null,
      communities,
      friendsCount,
      friendshipStatus: friendship?.status || null,
      friendshipRequester: friendship?.requester_id || null,
      isBlocked,
      stories,
      musicProfile,
      createdAt: u.created_at,
    });
  });

  // Weather live retrieval (Open-Meteo) + preferences (never exposes user's coordinates)
  router.post('/weather/sync', requireAuth, async (req: AuthRequest, res: Response) => {
    const userId = req.user!.id;
    const lat = Number(req.body.lat);
    const lon = Number(req.body.lon);
    const locationEnabled = req.body.locationEnabled !== undefined ? (req.body.locationEnabled ? 1 : 0) : undefined;
    const fallback = sanitizeText(req.body.fallbackCondition || '', 32);

    const curr = db.prepare(`SELECT * FROM weather_preferences WHERE user_id = ?`).get(userId) as any;

    if (fallback && ['clear_night', 'cloudy', 'rain', 'heavy_rain', 'thunderstorm', 'snow'].includes(fallback)) {
      db.prepare(`UPDATE weather_preferences SET fallback_condition = ?, last_condition = ?, last_updated_at = ? WHERE user_id = ?`)
        .run(fallback, fallback, Date.now(), userId);
    }
    if (locationEnabled !== undefined) {
      db.prepare(`UPDATE weather_preferences SET location_enabled = ? WHERE user_id = ?`).run(locationEnabled, userId);
    }

    if (Number.isFinite(lat) && Number.isFinite(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180) {
      try {
        const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(2)}&longitude=${lon.toFixed(2)}&current=temperature_2m,weather_code,cloud_cover,precipitation`;
        const resp = await fetch(url);
        if (!resp.ok) throw new Error('Weather API unavailable');
        const data = (await resp.json()) as any;
        const c = data.current || {};
        const condition = mapWmoToCondition(Number(c.weather_code || 0), Number(c.precipitation || 0), Number(c.cloud_cover || 0));
        const tempC = typeof c.temperature_2m === 'number' ? c.temperature_2m : null;

        db.prepare(
          `UPDATE weather_preferences SET location_enabled = 1, last_condition = ?, last_temp_c = ?, last_updated_at = ? WHERE user_id = ?`
        ).run(condition, tempC, Date.now(), userId);

        const updated = db.prepare(`SELECT * FROM weather_preferences WHERE user_id = ?`).get(userId);
        return res.json({ weather: updated });
      } catch {
        const updated = db.prepare(`SELECT * FROM weather_preferences WHERE user_id = ?`).get(userId);
        return res.json({ weather: updated, warning: 'Could not reach live weather service; using fallback atmosphere.' });
      }
    }

    const updated = db.prepare(`SELECT * FROM weather_preferences WHERE user_id = ?`).get(userId) || curr;
    res.json({ weather: updated });
  });

  // Global atmosphere (Aurora activity + World Storm)
  router.get('/atmosphere', requireAuth, (_req: AuthRequest, res: Response) => {
    const row = db.prepare(`SELECT value_json FROM global_state WHERE key = 'atmosphere'`).get() as any;
    res.json(row ? JSON.parse(row.value_json) : { auroraActivity: 34, worldStormActive: false });
  });

  // Tenor GIF search + saved favorites
  router.get('/gifs/search', requireAuth, async (req: AuthRequest, res: Response) => {
    const q = sanitizeText(req.query.q, 80);
    const tenorKey = (process.env.TENOR_API_KEY || '').trim();

    if (tenorKey) {
      try {
        const endpoint = q
          ? `https://tenor.googleapis.com/v2/search?q=${encodeURIComponent(q)}&key=${encodeURIComponent(tenorKey)}&limit=18&media_filter=gif,tinygif`
          : `https://tenor.googleapis.com/v2/featured?key=${encodeURIComponent(tenorKey)}&limit=18&media_filter=gif,tinygif`;
        const resp = await fetch(endpoint);
        if (resp.ok) {
          const data = (await resp.json()) as any;
          const results = (data.results || []).map((r: any) => ({
            id: r.id,
            title: r.content_description || 'Tenor GIF',
            url: r.media_formats?.gif?.url || r.media_formats?.tinygif?.url,
            preview: r.media_formats?.tinygif?.url || r.media_formats?.gif?.url,
          })).filter((g: any) => g.url);
          return res.json({ source: 'tenor', gifs: results });
        }
      } catch (err) {
        console.error('Tenor lookup error:', err);
      }
    }

    const filtered = q
      ? BUILTIN_STICKERS.filter((s) => s.title.toLowerCase().includes(q.toLowerCase()))
      : BUILTIN_STICKERS;
    res.json({
      source: 'builtin',
      note: 'Configure TENOR_API_KEY in Secrets to enable live Tenor GIF search. Showing built-in atmospheric stickers.',
      gifs: filtered,
    });
  });

  router.get('/gifs/favorites', requireAuth, (req: AuthRequest, res: Response) => {
    const rows = db.prepare(`SELECT * FROM favorite_gifs WHERE user_id = ? ORDER BY created_at DESC`).all(req.user!.id);
    res.json({ favorites: rows });
  });

  router.post('/gifs/favorites', requireAuth, (req: AuthRequest, res: Response) => {
    const gifUrl = sanitizeText(req.body.url, 500);
    const title = sanitizeText(req.body.title, 100);
    const previewUrl = sanitizeText(req.body.preview || gifUrl, 500);
    if (!gifUrl) return res.status(400).json({ error: 'GIF URL required.' });

    db.prepare(`INSERT OR IGNORE INTO favorite_gifs (id, user_id, gif_url, title, preview_url, created_at) VALUES (?, ?, ?, ?, ?, ?)`)
      .run(`fav-${crypto.randomUUID()}`, req.user!.id, gifUrl, title, previewUrl, Date.now());
    const rows = db.prepare(`SELECT * FROM favorite_gifs WHERE user_id = ? ORDER BY created_at DESC`).all(req.user!.id);
    res.json({ favorites: rows });
  });

  router.delete('/gifs/favorites/:id', requireAuth, (req: AuthRequest, res: Response) => {
    db.prepare(`DELETE FROM favorite_gifs WHERE id = ? AND user_id = ?`).run(sanitizeText(req.params.id, 100), req.user!.id);
    res.json({ ok: true });
  });

  // Friends & Blocking
  router.get('/friends', requireAuth, (req: AuthRequest, res: Response) => {
    const userId = req.user!.id;
    const rows = db
      .prepare(
        `SELECT f.*,
                u1.username as r_username, p1.display_name as r_display_name, p1.avatar_url as r_avatar, p1.accent_color as r_accent,
                u2.username as a_username, p2.display_name as a_display_name, p2.avatar_url as a_avatar, p2.accent_color as a_accent
         FROM friendships f
         JOIN users u1 ON u1.id = f.requester_id
         JOIN profiles p1 ON p1.user_id = f.requester_id
         JOIN users u2 ON u2.id = f.addressee_id
         JOIN profiles p2 ON p2.user_id = f.addressee_id
         WHERE f.requester_id = ? OR f.addressee_id = ?
         ORDER BY f.updated_at DESC`
      )
      .all(userId, userId) as any[];

    const formatted = rows.map((r) => {
      const otherIsAddressee = r.requester_id === userId;
      const otherId = otherIsAddressee ? r.addressee_id : r.requester_id;
      return {
        id: r.id,
        status: r.status,
        direction: otherIsAddressee ? 'outgoing' : 'incoming',
        user: {
          id: otherId,
          username: otherIsAddressee ? r.a_username : r.r_username,
          displayName: otherIsAddressee ? r.a_display_name : r.r_display_name,
          avatarUrl: otherIsAddressee ? r.a_avatar : r.r_avatar,
          accentColor: otherIsAddressee ? r.a_accent : r.r_accent,
          presence: hub.getEffectivePresence(otherId, req.user!.role === 'admin'),
        },
        updatedAt: r.updated_at,
      };
    });

    res.json({ friendships: formatted });
  });

  router.post('/friends/request', requireAuth, (req: AuthRequest, res: Response) => {
    const requesterId = req.user!.id;
    const targetUsername = sanitizeText(req.body.username, 64);
    const targetIdParam = sanitizeText(req.body.userId, 100);

    const target = (
      targetIdParam
        ? db.prepare(`SELECT id, username FROM users WHERE id = ? AND is_bot = 0`).get(targetIdParam)
        : db.prepare(`SELECT id, username FROM users WHERE username = ? AND is_bot = 0`).get(targetUsername)
    ) as any;

    if (!target) return res.status(404).json({ error: 'User not found.' });
    if (target.id === requesterId) return res.status(400).json({ error: 'Cannot add yourself.' });

    const targetPrefs = db.prepare(`SELECT friend_req_privacy FROM user_preferences WHERE user_id = ?`).get(target.id) as any;
    if (targetPrefs?.friend_req_privacy === 'none') {
      return res.status(403).json({ error: 'This user is not accepting friend requests.' });
    }

    const existing = db
      .prepare(`SELECT * FROM friendships WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)`)
      .get(requesterId, target.id, target.id, requesterId) as any;

    if (existing) {
      if (existing.status === 'blocked') return res.status(403).json({ error: 'Unable to send friend request.' });
      if (existing.status === 'accepted') return res.status(400).json({ error: 'Already friends.' });
      return res.status(400).json({ error: 'Friend request already pending.' });
    }

    const now = Date.now();
    const id = `fr-${crypto.randomUUID()}`;
    db.prepare(`INSERT INTO friendships (id, requester_id, addressee_id, status, created_at, updated_at) VALUES (?, ?, ?, 'pending', ?, ?)`)
      .run(id, requesterId, target.id, now, now);

    const requesterProf = db.prepare(`SELECT display_name FROM profiles WHERE user_id = ?`).get(requesterId) as any;
    const notifId = `notif-${crypto.randomUUID()}`;
    db.prepare(`
      INSERT INTO notifications (id, user_id, type, title, body, link_scope_type, link_scope_id, actor_id, is_read, created_at)
      VALUES (?, ?, 'friend_request', 'Friend Request', ?, 'friends', ?, ?, 0, ?)
    `).run(notifId, target.id, `${requesterProf?.display_name || req.user!.username} sent you a friend request.`, requesterId, requesterId, now);

    hub.sendToUser(target.id, { type: 'notification:new', id: notifId });
    hub.sendToUser(target.id, { type: 'friends:refresh' });

    res.status(201).json({ ok: true, id });
  });

  router.post('/friends/:id/accept', requireAuth, (req: AuthRequest, res: Response) => {
    const row = db.prepare(`SELECT * FROM friendships WHERE id = ? AND addressee_id = ? AND status = 'pending'`).get(req.params.id, req.user!.id) as any;
    if (!row) return res.status(404).json({ error: 'Friend request not found.' });

    const now = Date.now();
    db.prepare(`UPDATE friendships SET status = 'accepted', updated_at = ? WHERE id = ?`).run(now, row.id);
    const prof = db.prepare(`SELECT display_name FROM profiles WHERE user_id = ?`).get(req.user!.id) as any;
    const notifId = `notif-${crypto.randomUUID()}`;
    db.prepare(`
      INSERT INTO notifications (id, user_id, type, title, body, actor_id, is_read, created_at)
      VALUES (?, ?, 'friend_accept', 'Friend Request Accepted', ?, ?, 0, ?)
    `).run(notifId, row.requester_id, `${prof?.display_name || req.user!.username} accepted your friend request.`, req.user!.id, now);

    hub.sendToUser(row.requester_id, { type: 'notification:new', id: notifId });
    hub.sendToUser(row.requester_id, { type: 'friends:refresh' });
    res.json({ ok: true });
  });

  router.post('/friends/:id/reject', requireAuth, (req: AuthRequest, res: Response) => {
    const row = db.prepare(`SELECT * FROM friendships WHERE id = ? AND (addressee_id = ? OR requester_id = ?)`).get(req.params.id, req.user!.id, req.user!.id) as any;
    if (!row) return res.status(404).json({ error: 'Relationship not found.' });
    db.prepare(`DELETE FROM friendships WHERE id = ?`).run(row.id);
    hub.sendToUser(row.requester_id, { type: 'friends:refresh' });
    hub.sendToUser(row.addressee_id, { type: 'friends:refresh' });
    res.json({ ok: true });
  });

  router.post('/friends/block/:targetUserId', requireAuth, (req: AuthRequest, res: Response) => {
    const me = req.user!.id;
    const target = sanitizeText(req.params.targetUserId, 100);
    if (me === target) return res.status(400).json({ error: 'Cannot block yourself.' });

    const now = Date.now();
    db.prepare(`DELETE FROM friendships WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)`)
      .run(me, target, target, me);
    db.prepare(`INSERT INTO friendships (id, requester_id, addressee_id, status, created_at, updated_at) VALUES (?, ?, ?, 'blocked', ?, ?)`)
      .run(`fr-${crypto.randomUUID()}`, me, target, now, now);
    res.json({ ok: true });
  });

  router.post('/friends/unblock/:targetUserId', requireAuth, (req: AuthRequest, res: Response) => {
    db.prepare(`DELETE FROM friendships WHERE requester_id = ? AND addressee_id = ? AND status = 'blocked'`)
      .run(req.user!.id, sanitizeText(req.params.targetUserId, 100));
    res.json({ ok: true });
  });

  // Notifications
  router.get('/notifications', requireAuth, (req: AuthRequest, res: Response) => {
    const rows = db
      .prepare(`SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50`)
      .all(req.user!.id);
    res.json({ notifications: rows });
  });

  router.post('/notifications/read-all', requireAuth, (req: AuthRequest, res: Response) => {
    db.prepare(`UPDATE notifications SET is_read = 1 WHERE user_id = ?`).run(req.user!.id);
    res.json({ ok: true });
  });

  router.post('/notifications/:id/read', requireAuth, (req: AuthRequest, res: Response) => {
    db.prepare(`UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?`).run(req.params.id, req.user!.id);
    res.json({ ok: true });
  });

  // Global Search (Users, Communities, Channels, Authorized Messages, Events, Knowledge)
  router.get('/search', requireAuth, (req: AuthRequest, res: Response) => {
    const q = sanitizeText(req.query.q, 80);
    if (q.length < 2) {
      return res.json({ users: [], communities: [], channels: [], messages: [], events: [], knowledge: [] });
    }
    const like = `%${q}%`;
    const userId = req.user!.id;

    const users = db
      .prepare(
        `SELECT u.id, u.username, p.display_name, p.avatar_url
         FROM users u JOIN profiles p ON p.user_id = u.id
         WHERE u.status = 'active' AND u.is_bot = 0 AND (u.username LIKE ? OR p.display_name LIKE ?)
         LIMIT 10`
      )
      .all(like, like);

    const communities = db
      .prepare(
        `SELECT id, name, description, icon_url, invite_code
         FROM communities
         WHERE name LIKE ? OR description LIKE ?
         LIMIT 10`
      )
      .all(like, like);

    const channels = db
      .prepare(
        `SELECT ch.id, ch.name, ch.type, ch.community_id, c.name as community_name
         FROM channels ch
         JOIN communities c ON c.id = ch.community_id
         JOIN community_members cm ON cm.community_id = c.id AND cm.user_id = ?
         WHERE ch.name LIKE ? OR ch.topic LIKE ?
         LIMIT 12`
      )
      .all(userId, like, like);

    const messages = db
      .prepare(
        `SELECT m.id, m.scope_type, m.scope_id, m.content, m.created_at, p.display_name as sender_name
         FROM messages m
         JOIN profiles p ON p.user_id = m.sender_id
         WHERE m.is_deleted = 0 AND m.content LIKE ? AND (
           (m.scope_type = 'channel' AND EXISTS (
             SELECT 1 FROM channels ch JOIN community_members cm ON cm.community_id = ch.community_id
             WHERE ch.id = m.scope_id AND cm.user_id = ?
           )) OR
           (m.scope_type = 'dm' AND EXISTS (
             SELECT 1 FROM direct_messages d WHERE d.id = m.scope_id AND (d.user1_id = ? OR d.user2_id = ?)
           )) OR
           (m.scope_type = 'group' AND EXISTS (
             SELECT 1 FROM group_members gm WHERE gm.group_id = m.scope_id AND gm.user_id = ?
           ))
         )
         ORDER BY m.created_at DESC LIMIT 15`
      )
      .all(like, userId, userId, userId, userId);

    const events = db
      .prepare(
        `SELECT e.id, e.title, e.event_date, e.event_time, e.community_id, c.name as community_name
         FROM events e
         JOIN communities c ON c.id = e.community_id
         JOIN community_members cm ON cm.community_id = c.id AND cm.user_id = ?
         WHERE e.title LIKE ? OR e.description LIKE ?
         LIMIT 10`
      )
      .all(userId, like, like);

    const knowledge = db
      .prepare(
        `SELECT k.id, k.title, k.category, k.community_id, c.name as community_name
         FROM community_knowledge k
         JOIN communities c ON c.id = k.community_id
         JOIN community_members cm ON cm.community_id = c.id AND cm.user_id = ?
         WHERE k.title LIKE ? OR k.content LIKE ?
         LIMIT 10`
      )
      .all(userId, like, like);

    res.json({ users, communities, channels, messages, events, knowledge });
  });

  // Reporting System
  router.post('/reports', requireAuth, rateLimit(15, 60_000), (req: AuthRequest, res: Response) => {
    const entityType = sanitizeText(req.body.entityType, 24);
    const entityId = sanitizeText(req.body.entityId, 120);
    const reason = sanitizeText(req.body.reason, 500);
    const context = req.body.context ? JSON.stringify(req.body.context).slice(0, 2000) : '{}';

    if (!['user', 'message', 'story', 'community', 'group'].includes(entityType) || !entityId || !reason) {
      return res.status(400).json({ error: 'Report entity type, ID, and reason are required.' });
    }

    const id = `rep-${crypto.randomUUID()}`;
    const now = Date.now();
    db.prepare(
      `INSERT INTO reports (id, reporter_id, entity_type, entity_id, reason, context_json, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'OPEN', ?, ?)`
    ).run(id, req.user!.id, entityType, entityId, reason, context, now, now);

    hub.pushAdminMetrics();
    hub.broadcastToScope('admin', { type: 'admin:report_new', reportId: id });
    res.status(201).json({ ok: true, id });
  });

  return router;
}
