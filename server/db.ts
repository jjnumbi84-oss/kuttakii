import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { hashPassword } from './security.ts';

const dataDir = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

export const db = new Database(path.join(dataDir, 'aurora_nexus.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      email TEXT NOT NULL DEFAULT '',
      password_hash TEXT NOT NULL,
      recovery_code_hash TEXT NOT NULL DEFAULT '',
      recovery_code_expires_at INTEGER,
      role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('user', 'admin')),
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'suspended', 'disabled')),
      presence TEXT NOT NULL DEFAULT 'online' CHECK(presence IN ('online', 'idle', 'dnd', 'offline', 'invisible')),
      onboarding_completed INTEGER NOT NULL DEFAULT 0,
      is_bot INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      last_active_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS profiles (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      display_name TEXT NOT NULL,
      avatar_url TEXT NOT NULL DEFAULT '',
      personality TEXT NOT NULL DEFAULT '',
      bio TEXT NOT NULL DEFAULT '',
      accent_color TEXT NOT NULL DEFAULT '#34d399',
      profile_effect TEXT NOT NULL DEFAULT 'aurora_shimmer',
      music_title TEXT NOT NULL DEFAULT '',
      music_artist TEXT NOT NULL DEFAULT '',
      show_music INTEGER NOT NULL DEFAULT 0,
      current_activity TEXT NOT NULL DEFAULT '',
      show_activity INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS user_preferences (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      theme TEXT NOT NULL DEFAULT 'deep_night',
      bg_intensity INTEGER NOT NULL DEFAULT 75,
      aurora_intensity INTEGER NOT NULL DEFAULT 80,
      particle_effects INTEGER NOT NULL DEFAULT 1,
      animation_intensity INTEGER NOT NULL DEFAULT 80,
      weather_effects_enabled INTEGER NOT NULL DEFAULT 1,
      rain_effects INTEGER NOT NULL DEFAULT 1,
      thunder_effects INTEGER NOT NULL DEFAULT 1,
      lightning_effects INTEGER NOT NULL DEFAULT 1,
      ambience_enabled INTEGER NOT NULL DEFAULT 1,
      reduced_motion INTEGER NOT NULL DEFAULT 0,
      low_perf_mode INTEGER NOT NULL DEFAULT 0,
      text_size TEXT NOT NULL DEFAULT 'md',
      high_contrast INTEGER NOT NULL DEFAULT 0,
      master_volume REAL NOT NULL DEFAULT 0.65,
      ambient_volume REAL NOT NULL DEFAULT 0.4,
      message_volume REAL NOT NULL DEFAULT 0.7,
      notification_volume REAL NOT NULL DEFAULT 0.75,
      message_sound TEXT NOT NULL DEFAULT 'crystalline',
      mention_sound TEXT NOT NULL DEFAULT 'chime_high',
      call_sound TEXT NOT NULL DEFAULT 'aurora_pulse',
      notification_sound TEXT NOT NULL DEFAULT 'soft_bell',
      ambient_sound TEXT NOT NULL DEFAULT 'cosmic_rain',
      dm_privacy TEXT NOT NULL DEFAULT 'everyone' CHECK(dm_privacy IN ('everyone', 'friends', 'none')),
      friend_req_privacy TEXT NOT NULL DEFAULT 'everyone' CHECK(friend_req_privacy IN ('everyone', 'none')),
      presence_privacy TEXT NOT NULL DEFAULT 'everyone' CHECK(presence_privacy IN ('everyone', 'friends', 'nobody')),
      story_privacy TEXT NOT NULL DEFAULT 'everyone' CHECK(story_privacy IN ('everyone', 'friends')),
      mention_privacy TEXT NOT NULL DEFAULT 'everyone' CHECK(mention_privacy IN ('everyone', 'friends')),
      call_privacy TEXT NOT NULL DEFAULT 'everyone' CHECK(call_privacy IN ('everyone', 'friends', 'none'))
    );

    CREATE TABLE IF NOT EXISTS weather_preferences (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      location_enabled INTEGER NOT NULL DEFAULT 0,
      fallback_condition TEXT NOT NULL DEFAULT 'clear_night',
      last_condition TEXT NOT NULL DEFAULT 'clear_night',
      last_temp_c REAL,
      last_updated_at INTEGER
    );

    CREATE TABLE IF NOT EXISTS music_profiles (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      is_public INTEGER NOT NULL DEFAULT 1,
      show_presence INTEGER NOT NULL DEFAULT 1,
      currently_playing_track_id TEXT,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS music_tracks (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      position INTEGER NOT NULL DEFAULT 0,
      title TEXT NOT NULL,
      artist TEXT NOT NULL,
      audio_url TEXT NOT NULL,
      duration_sec INTEGER NOT NULL DEFAULT 180,
      rights_confirmed INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_music_tracks_user ON music_tracks(user_id, position);

    CREATE TABLE IF NOT EXISTS user_sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      device_label TEXT NOT NULL,
      user_agent TEXT NOT NULL,
      ip_address TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      last_active_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      is_revoked INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON user_sessions(user_id, is_revoked);

    CREATE TABLE IF NOT EXISTS friendships (
      id TEXT PRIMARY KEY,
      requester_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      addressee_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status TEXT NOT NULL CHECK(status IN ('pending', 'accepted', 'blocked')),
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      UNIQUE(requester_id, addressee_id)
    );
    CREATE INDEX IF NOT EXISTS idx_friendships_users ON friendships(requester_id, addressee_id, status);

    CREATE TABLE IF NOT EXISTS communities (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      icon_url TEXT NOT NULL DEFAULT '',
      banner_url TEXT NOT NULL DEFAULT '',
      accent_color TEXT NOT NULL DEFAULT '#34d399',
      welcome_message TEXT NOT NULL DEFAULT 'Welcome to the night sanctuary.',
      rules TEXT NOT NULL DEFAULT 'Be respectful, protect privacy, and keep the atmosphere calm.',
      invite_code TEXT NOT NULL UNIQUE,
      background_overlay TEXT NOT NULL DEFAULT 'aurora_mist',
      custom_sound TEXT NOT NULL DEFAULT 'crystalline',
      ai_assistant_enabled INTEGER NOT NULL DEFAULT 0,
      message_effects_enabled INTEGER NOT NULL DEFAULT 1,
      games_enabled INTEGER NOT NULL DEFAULT 1,
      custom_emojis_json TEXT NOT NULL DEFAULT '["🌌","❄️","⚡","🎧","🔥","🌙","✨","🛰️"]',
      custom_stickers_json TEXT NOT NULL DEFAULT '[]',
      trigger_effects_json TEXT NOT NULL DEFAULT '{"happy birthday":"confetti","aurora":"aurora_flare","thunder":"storm_flash","gg":"starburst"}',
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS community_roles (
      id TEXT PRIMARY KEY,
      community_id TEXT NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      color TEXT NOT NULL DEFAULT '#94a3b8',
      permissions_json TEXT NOT NULL DEFAULT '{"manage_channels":false,"manage_members":false,"manage_knowledge":false}',
      position INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS community_members (
      id TEXT PRIMARY KEY,
      community_id TEXT NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role_id TEXT REFERENCES community_roles(id) ON DELETE SET NULL,
      is_moderator INTEGER NOT NULL DEFAULT 0,
      nickname TEXT NOT NULL DEFAULT '',
      avatar_url TEXT NOT NULL DEFAULT '',
      joined_at INTEGER NOT NULL,
      UNIQUE(community_id, user_id)
    );
    CREATE INDEX IF NOT EXISTS idx_comm_members_user ON community_members(user_id, community_id);

    CREATE TABLE IF NOT EXISTS channels (
      id TEXT PRIMARY KEY,
      community_id TEXT NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
      category TEXT NOT NULL DEFAULT 'GENERAL',
      name TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'text' CHECK(type IN ('text', 'voice', 'video', 'games', 'knowledge', 'events')),
      topic TEXT NOT NULL DEFAULT '',
      position INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_channels_comm ON channels(community_id, position);

    CREATE TABLE IF NOT EXISTS channel_permissions (
      id TEXT PRIMARY KEY,
      channel_id TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
      role_id TEXT REFERENCES community_roles(id) ON DELETE CASCADE,
      can_view INTEGER NOT NULL DEFAULT 1,
      can_send INTEGER NOT NULL DEFAULT 1,
      can_manage INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS direct_messages (
      id TEXT PRIMARY KEY,
      user1_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      user2_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at INTEGER NOT NULL,
      last_message_at INTEGER NOT NULL,
      UNIQUE(user1_id, user2_id)
    );

    CREATE TABLE IF NOT EXISTS group_messages (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      avatar_url TEXT NOT NULL DEFAULT '',
      invite_code TEXT NOT NULL UNIQUE,
      created_at INTEGER NOT NULL,
      last_message_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS group_members (
      group_id TEXT NOT NULL REFERENCES group_messages(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      is_admin INTEGER NOT NULL DEFAULT 0,
      joined_at INTEGER NOT NULL,
      PRIMARY KEY (group_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS polls (
      id TEXT PRIMARY KEY,
      scope_type TEXT NOT NULL CHECK(scope_type IN ('channel', 'dm', 'group')),
      scope_id TEXT NOT NULL,
      creator_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      question TEXT NOT NULL,
      options_json TEXT NOT NULL,
      allow_multiple INTEGER NOT NULL DEFAULT 0,
      is_anonymous INTEGER NOT NULL DEFAULT 0,
      is_closed INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS poll_votes (
      id TEXT PRIMARY KEY,
      poll_id TEXT NOT NULL REFERENCES polls(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      option_index INTEGER NOT NULL,
      created_at INTEGER NOT NULL,
      UNIQUE(poll_id, user_id, option_index)
    );

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      scope_type TEXT NOT NULL CHECK(scope_type IN ('channel', 'dm', 'group')),
      scope_id TEXT NOT NULL,
      sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      reply_to_id TEXT REFERENCES messages(id) ON DELETE SET NULL,
      content TEXT NOT NULL DEFAULT '',
      gif_url TEXT NOT NULL DEFAULT '',
      poll_id TEXT REFERENCES polls(id) ON DELETE SET NULL,
      effect_trigger TEXT NOT NULL DEFAULT '',
      mentions_json TEXT NOT NULL DEFAULT '[]',
      is_edited INTEGER NOT NULL DEFAULT 0,
      is_deleted INTEGER NOT NULL DEFAULT 0,
      deleted_at INTEGER,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_messages_scope ON messages(scope_type, scope_id, created_at);

    CREATE TABLE IF NOT EXISTS message_reactions (
      id TEXT PRIMARY KEY,
      message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      emoji TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      UNIQUE(message_id, user_id, emoji)
    );

    CREATE TABLE IF NOT EXISTS message_attachments (
      id TEXT PRIMARY KEY,
      message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
      file_url TEXT NOT NULL,
      file_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS message_reads (
      scope_type TEXT NOT NULL,
      scope_id TEXT NOT NULL,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      last_read_at INTEGER NOT NULL,
      PRIMARY KEY (scope_type, scope_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS stories (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      media_type TEXT NOT NULL CHECK(media_type IN ('image', 'video', 'audio', 'text', 'gif')),
      media_url TEXT NOT NULL DEFAULT '',
      text_content TEXT NOT NULL DEFAULT '',
      bg_gradient TEXT NOT NULL DEFAULT 'from-slate-950 via-emerald-950 to-indigo-950',
      mentions_json TEXT NOT NULL DEFAULT '[]',
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_stories_expires ON stories(expires_at, created_at);

    CREATE TABLE IF NOT EXISTS story_views (
      story_id TEXT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
      viewer_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      viewed_at INTEGER NOT NULL,
      PRIMARY KEY (story_id, viewer_id)
    );

    CREATE TABLE IF NOT EXISTS story_reactions (
      id TEXT PRIMARY KEY,
      story_id TEXT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      emoji TEXT NOT NULL DEFAULT '',
      reply_text TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      link_scope_type TEXT NOT NULL DEFAULT '',
      link_scope_id TEXT NOT NULL DEFAULT '',
      actor_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id, is_read, created_at);

    CREATE TABLE IF NOT EXISTS calls (
      id TEXT PRIMARY KEY,
      scope_type TEXT NOT NULL CHECK(scope_type IN ('dm', 'group', 'channel')),
      scope_id TEXT NOT NULL,
      caller_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      call_type TEXT NOT NULL CHECK(call_type IN ('voice', 'video')),
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('ringing', 'active', 'ended')),
      started_at INTEGER NOT NULL,
      ended_at INTEGER
    );

    CREATE TABLE IF NOT EXISTS call_participants (
      call_id TEXT NOT NULL REFERENCES calls(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      muted INTEGER NOT NULL DEFAULT 0,
      video_on INTEGER NOT NULL DEFAULT 0,
      screen_sharing INTEGER NOT NULL DEFAULT 0,
      joined_at INTEGER NOT NULL,
      left_at INTEGER,
      PRIMARY KEY (call_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS events (
      id TEXT PRIMARY KEY,
      community_id TEXT NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
      organizer_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      event_date TEXT NOT NULL,
      event_time TEXT NOT NULL,
      linked_channel_id TEXT REFERENCES channels(id) ON DELETE SET NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS event_attendees (
      event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'going',
      joined_at INTEGER NOT NULL,
      PRIMARY KEY (event_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS community_knowledge (
      id TEXT PRIMARY KEY,
      community_id TEXT NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
      author_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      category TEXT NOT NULL DEFAULT 'Guide',
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      link_url TEXT NOT NULL DEFAULT '',
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS community_achievements (
      id TEXT PRIMARY KEY,
      community_id TEXT NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
      key TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      icon TEXT NOT NULL,
      unlocked_at INTEGER NOT NULL,
      UNIQUE(community_id, key)
    );

    CREATE TABLE IF NOT EXISTS community_games (
      id TEXT PRIMARY KEY,
      community_id TEXT NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
      channel_id TEXT NOT NULL,
      game_type TEXT NOT NULL,
      state_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      winner_id TEXT,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS game_scores (
      community_id TEXT NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      game_type TEXT NOT NULL,
      wins INTEGER NOT NULL DEFAULT 0,
      points INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (community_id, user_id, game_type)
    );

    CREATE TABLE IF NOT EXISTS reports (
      id TEXT PRIMARY KEY,
      reporter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      entity_type TEXT NOT NULL CHECK(entity_type IN ('user', 'message', 'story', 'community', 'group')),
      entity_id TEXT NOT NULL,
      reason TEXT NOT NULL,
      context_json TEXT NOT NULL DEFAULT '{}',
      status TEXT NOT NULL DEFAULT 'OPEN' CHECK(status IN ('OPEN', 'REVIEWING', 'RESOLVED', 'DISMISSED')),
      reviewed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      resolution_note TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS admin_actions (
      id TEXT PRIMARY KEY,
      admin_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      action_type TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      reason TEXT NOT NULL,
      metadata_json TEXT NOT NULL DEFAULT '{}',
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS favorite_gifs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      gif_url TEXT NOT NULL,
      title TEXT NOT NULL DEFAULT '',
      preview_url TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      UNIQUE(user_id, gif_url)
    );

    CREATE TABLE IF NOT EXISTS global_state (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS password_reset_requests (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      username TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING', 'CODE_ISSUED', 'COMPLETED', 'DISMISSED')),
      issued_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
  `);

  // Safe column additions for existing databases
  const userCols = (db.prepare(`PRAGMA table_info(users)`).all() as any[]).map((c) => c.name);
  if (!userCols.includes('onboarding_completed')) {
    db.exec(`ALTER TABLE users ADD COLUMN onboarding_completed INTEGER NOT NULL DEFAULT 1;`);
  }
  if (!userCols.includes('recovery_code_expires_at')) {
    db.exec(`ALTER TABLE users ADD COLUMN recovery_code_expires_at INTEGER;`);
  }

  const msgCols = (db.prepare(`PRAGMA table_info(messages)`).all() as any[]).map((c) => c.name);
  if (!msgCols.includes('deleted_at')) {
    db.exec(`ALTER TABLE messages ADD COLUMN deleted_at INTEGER;`);
  }

  const prefCols = (db.prepare(`PRAGMA table_info(user_preferences)`).all() as any[]).map((c) => c.name);
  const newPrefCols: Array<[string, string]> = [
    ['particle_effects', 'INTEGER NOT NULL DEFAULT 1'],
    ['animation_intensity', 'INTEGER NOT NULL DEFAULT 80'],
    ['rain_effects', 'INTEGER NOT NULL DEFAULT 1'],
    ['thunder_effects', 'INTEGER NOT NULL DEFAULT 1'],
    ['lightning_effects', 'INTEGER NOT NULL DEFAULT 1'],
    ['ambience_enabled', 'INTEGER NOT NULL DEFAULT 1'],
    ['ambient_sound', "TEXT NOT NULL DEFAULT 'cosmic_rain'"],
  ];
  for (const [col, def] of newPrefCols) {
    if (!prefCols.includes(col)) {
      db.exec(`ALTER TABLE user_preferences ADD COLUMN ${col} ${def};`);
    }
  }

  // Enforce sole designated administrator @spirituallymongolian
  db.prepare(`UPDATE users SET role = 'admin' WHERE LOWER(username) = 'spirituallymongolian'`).run();
  db.prepare(`UPDATE users SET role = 'user' WHERE LOWER(username) != 'spirituallymongolian' AND role = 'admin'`).run();

  // Clean legacy themed image paths & legacy seed IDs if upgrading from prior DB
  const imageReplacements: Array<[string, string]> = [
    ['/src/assets/images/aurora_fjord_hero_1796136120252.jpg', '/src/assets/images/aurora_horizon_hero.jpg'],
    ['/src/assets/images/avatar_aurora_architect_1796136122387.jpg', '/src/assets/images/avatar_architect.jpg'],
    ['/src/assets/images/avatar_aurora_bot_1796136122428.jpg', '/src/assets/images/avatar_nexus_ai.jpg'],
    ['/src/assets/images/avatar_nordic_explorer_1796136121622.jpg', '/src/assets/images/avatar_voyager.jpg'],
    ['/src/assets/images/community_nordic_observatory_1796136120534.jpg', '/src/assets/images/community_observatory.jpg'],
  ];
  for (const [oldPath, newPath] of imageReplacements) {
    db.prepare(`UPDATE profiles SET avatar_url = ? WHERE avatar_url = ?`).run(newPath, oldPath);
    db.prepare(`UPDATE communities SET icon_url = ? WHERE icon_url = ?`).run(newPath, oldPath);
    db.prepare(`UPDATE communities SET banner_url = ? WHERE banner_url = ?`).run(newPath, oldPath);
    db.prepare(`UPDATE group_messages SET avatar_url = ? WHERE avatar_url = ?`).run(newPath, oldPath);
    db.prepare(`UPDATE stories SET media_url = ? WHERE media_url = ?`).run(newPath, oldPath);
  }

  db.prepare(`UPDATE profiles SET personality = '' WHERE personality != ''`).run();
  db.prepare(`UPDATE user_preferences SET theme = 'deep_night' WHERE theme IN ('nordic_night', 'deep_fjord', 'polar_twilight')`).run();
  db.prepare(`UPDATE user_preferences SET message_sound = 'starlight_pluck' WHERE message_sound = 'nordic_pluck'`).run();

  // Migrate legacy seeded showcase entities away from regional themes
  db.prepare(`DELETE FROM users WHERE id IN ('bot-aurora', 'user-astrid', 'user-soren')`).run();
  db.prepare(`DELETE FROM communities WHERE id IN ('comm-nordic-observatory', 'comm-fjord-studio')`).run();
  db.prepare(`DELETE FROM community_knowledge WHERE id = 'know-2'`).run();

  seedInitialWorld();
}

function seedInitialWorld() {
  const now = Date.now();

  db.prepare(`INSERT OR IGNORE INTO global_state (key, value_json, updated_at) VALUES (?, ?, ?)`)
    .run('atmosphere', JSON.stringify({ auroraActivity: 34, worldStormActive: false }), now);
  db.prepare(`INSERT OR IGNORE INTO global_state (key, value_json, updated_at) VALUES (?, ?, ?)`)
    .run('retention', JSON.stringify({ deletedMessageRetentionDays: 30 }), now);

  // Ensure Community AI Assistant identity exists (never counted in human user lists)
  const aiExists = db.prepare(`SELECT id FROM users WHERE id = 'ai-nexus'`).get();
  if (!aiExists) {
    db.prepare(`
      INSERT INTO users (id, username, email, password_hash, recovery_code_hash, role, status, presence, onboarding_completed, is_bot, created_at, last_active_at)
      VALUES ('ai-nexus', 'NexusAI', '', ?, '', 'user', 'active', 'online', 1, 1, ?, ?)
    `).run(crypto.randomBytes(32).toString('hex'), now, now);

    db.prepare(`
      INSERT INTO profiles (user_id, display_name, avatar_url, personality, bio, accent_color, profile_effect, current_activity, show_activity)
      VALUES ('ai-nexus', 'NexusAI Assistant', '/src/assets/images/avatar_nexus_ai.jpg', '', 'Optional community assistant for summaries, rules, polls, and events.', '#818cf8', 'aurora_shimmer', 'Assisting authorized communities', 1)
    `).run();

    db.prepare(`INSERT INTO user_preferences (user_id) VALUES ('ai-nexus')`).run();
    db.prepare(`INSERT INTO weather_preferences (user_id) VALUES ('ai-nexus')`).run();
  }

  const worldSeeded = db.prepare(`SELECT id FROM users WHERE id = ?`).get('user-mira');
  if (!worldSeeded) {
    const dummyHash = crypto.randomBytes(32).toString('hex');

    const seedUsers = [
      {
        id: 'user-mira',
        username: 'mira',
        displayName: 'Mira Lind',
        avatar: '/src/assets/images/avatar_architect.jpg',
        bio: 'Atmospheric designer & spatial systems builder. Curating calm night spaces.',
        accent: '#818cf8',
        activity: 'Observing orbital sky telemetry',
        presence: 'online',
      },
      {
        id: 'user-kael',
        username: 'kael',
        displayName: 'Kael Vance',
        avatar: '/src/assets/images/avatar_voyager.jpg',
        bio: 'Sound designer, astrophotographer, and chess strategist.',
        accent: '#34d399',
        activity: 'Composing nocturnal synth loops',
        presence: 'idle',
      },
    ];

    for (const u of seedUsers) {
      db.prepare(`
        INSERT INTO users (id, username, email, password_hash, recovery_code_hash, role, status, presence, onboarding_completed, is_bot, created_at, last_active_at)
        VALUES (?, ?, '', ?, '', 'user', 'active', ?, 1, 0, ?, ?)
      `).run(u.id, u.username, dummyHash, u.presence, now - 86400000 * 14, now - 60000);

      db.prepare(`
        INSERT INTO profiles (user_id, display_name, avatar_url, personality, bio, accent_color, profile_effect, music_title, music_artist, show_music, current_activity, show_activity)
        VALUES (?, ?, ?, '', ?, ?, 'aurora_shimmer', '', '', 1, ?, 1)
      `).run(u.id, u.displayName, u.avatar, u.bio, u.accent, u.activity);

      db.prepare(`INSERT INTO user_preferences (user_id) VALUES (?)`).run(u.id);
      db.prepare(`INSERT INTO weather_preferences (user_id) VALUES (?)`).run(u.id);
    }

    // Seed music profiles for showcase residents
    db.prepare(`INSERT OR IGNORE INTO music_profiles (user_id, is_public, show_presence, currently_playing_track_id, updated_at) VALUES (?, 1, 1, ?, ?)`)
      .run('user-mira', 'trk-mira-1', now);
    db.prepare(`INSERT OR IGNORE INTO music_tracks (id, user_id, position, title, artist, audio_url, duration_sec, rights_confirmed, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`)
      .run('trk-mira-1', 'user-mira', 0, 'Aurora Horizon Drift', 'Mira Lind (Original)', 'synth://aurora_drift', 210, now);
    db.prepare(`INSERT OR IGNORE INTO music_tracks (id, user_id, position, title, artist, audio_url, duration_sec, rights_confirmed, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`)
      .run('trk-mira-2', 'user-mira', 1, 'Velvet Ionosphere', 'Nexus Soundworks', 'synth://obsidian_pulse', 184, now);

    db.prepare(`INSERT OR IGNORE INTO music_profiles (user_id, is_public, show_presence, currently_playing_track_id, updated_at) VALUES (?, 1, 1, ?, ?)`)
      .run('user-kael', 'trk-kael-1', now);
    db.prepare(`INSERT OR IGNORE INTO music_tracks (id, user_id, position, title, artist, audio_url, duration_sec, rights_confirmed, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`)
      .run('trk-kael-1', 'user-kael', 0, 'Starlight Echoes', 'Kael Vance (Original)', 'synth://starlight_echo', 196, now);

    const comm1Id = 'comm-aether-observatory';
    db.prepare(`
      INSERT INTO communities (id, owner_id, name, description, icon_url, banner_url, accent_color, welcome_message, rules, invite_code, background_overlay, ai_assistant_enabled, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    `).run(
      comm1Id,
      'user-mira',
      'Aether Observatory',
      'Night sky photography, aurora forecasts, weather telemetry, and calm late-night conversation.',
      '/src/assets/images/avatar_architect.jpg',
      '/src/assets/images/community_observatory.jpg',
      '#34d399',
      'Welcome to Aether Observatory. Share your sky conditions, music, or quiet thoughts.',
      '1. Keep the atmosphere welcoming and respectful.\n2. Never share private coordinates without consent.\n3. Credit photographers and creators.',
      'AETHER-NIGHT',
      'aurora_mist',
      now - 86400000 * 12
    );

    const comm2Id = 'comm-horizon-lab';
    db.prepare(`
      INSERT INTO communities (id, owner_id, name, description, icon_url, banner_url, accent_color, welcome_message, rules, invite_code, background_overlay, ai_assistant_enabled, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    `).run(
      comm2Id,
      'user-kael',
      'Horizon Creative Lab',
      'Interactive shaders, sound design, sci-fi cinema clubs, and late-night chess & strategy.',
      '/src/assets/images/avatar_voyager.jpg',
      '/src/assets/images/aurora_horizon_hero.jpg',
      '#818cf8',
      'Welcome to Horizon Creative Lab. Experiment, collaborate, and play.',
      '1. Constructive feedback only.\n2. Tag spoilers in #cinema.\n3. Keep voice rooms open and inclusive.',
      'HORIZON-LAB',
      'starlight_drift',
      now - 86400000 * 9
    );

    for (const commId of [comm1Id, comm2Id]) {
      const ownerRoleId = `role-owner-${commId}`;
      const memberRoleId = `role-member-${commId}`;
      db.prepare(`INSERT INTO community_roles (id, community_id, name, color, permissions_json, position) VALUES (?, ?, ?, ?, ?, ?)`)
        .run(ownerRoleId, commId, 'Architect', '#34d399', JSON.stringify({ manage_channels: true, manage_members: true, manage_knowledge: true }), 1);
      db.prepare(`INSERT INTO community_roles (id, community_id, name, color, permissions_json, position) VALUES (?, ?, ?, ?, ?, ?)`)
        .run(memberRoleId, commId, 'Voyager', '#94a3b8', JSON.stringify({ manage_channels: false, manage_members: false, manage_knowledge: false }), 0);

      db.prepare(`INSERT INTO community_members (id, community_id, user_id, role_id, is_moderator, nickname, joined_at) VALUES (?, ?, ?, ?, 1, '', ?)`)
        .run(`cm-${commId}-mira`, commId, 'user-mira', commId === comm1Id ? ownerRoleId : memberRoleId, now - 86400000 * 10);
      db.prepare(`INSERT INTO community_members (id, community_id, user_id, role_id, is_moderator, nickname, joined_at) VALUES (?, ?, ?, ?, 1, '', ?)`)
        .run(`cm-${commId}-kael`, commId, 'user-kael', commId === comm2Id ? ownerRoleId : memberRoleId, now - 86400000 * 9);
    }

    const channels1 = [
      { id: 'ch-aether-general', category: 'GENERAL', name: 'general', type: 'text', topic: 'Evening check-ins, aurora sightings, and calm conversation', pos: 0 },
      { id: 'ch-aether-announcements', category: 'GENERAL', name: 'announcements', type: 'text', topic: 'Observatory updates and scheduled skywatches', pos: 1 },
      { id: 'ch-aether-lounge', category: 'VOICE', name: 'Lounge', type: 'voice', topic: 'Quiet voice sanctuary', pos: 2 },
      { id: 'ch-aether-skywatch', category: 'SPECIAL', name: 'Skywatch', type: 'video', topic: 'Live video skywatch and observatory room', pos: 3 },
    ];
    for (const ch of channels1) {
      db.prepare(`INSERT INTO channels (id, community_id, category, name, type, topic, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(ch.id, comm1Id, ch.category, ch.name, ch.type, ch.topic, ch.pos, now - 86400000 * 10);
    }

    const channels2 = [
      { id: 'ch-horizon-general', category: 'GENERAL', name: 'general', type: 'text', topic: 'Creative coding, sound design, and midnight builds', pos: 0 },
      { id: 'ch-horizon-cinema', category: 'SPECIAL', name: 'cinema', type: 'text', topic: 'Atmospheric cinema & sci-fi discussions', pos: 1 },
      { id: 'ch-horizon-gaming', category: 'VOICE', name: 'Gaming', type: 'voice', topic: 'Co-op voice channel', pos: 2 },
    ];
    for (const ch of channels2) {
      db.prepare(`INSERT INTO channels (id, community_id, category, name, type, topic, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(ch.id, comm2Id, ch.category, ch.name, ch.type, ch.topic, ch.pos, now - 86400000 * 9);
    }

    const pollId = 'poll-skywatch-1';
    db.prepare(`INSERT INTO polls (id, scope_type, scope_id, creator_id, question, options_json, allow_multiple, is_anonymous, is_closed, created_at) VALUES (?, 'channel', ?, ?, ?, ?, 0, 0, 0, ?)`)
      .run(pollId, 'ch-aether-general', 'user-mira', 'Which atmospheric event are you hoping to watch this week?', JSON.stringify(['Emerald Horizon Arcs', 'Overhead Corona', 'Meteor Shower']), now - 3600000 * 3);

    db.prepare(`INSERT INTO messages (id, scope_type, scope_id, sender_id, content, created_at, updated_at) VALUES (?, 'channel', ?, ?, ?, ?, ?)`)
      .run('msg-seed-1', 'ch-aether-general', 'user-mira', 'Solar wind telemetry just ticked up — vibrant horizon arcs are glowing tonight. Share your local sky conditions or start a poll anytime.', now - 3600000 * 5, now - 3600000 * 5);

    db.prepare(`INSERT INTO messages (id, scope_type, scope_id, sender_id, content, poll_id, created_at, updated_at) VALUES (?, 'channel', ?, ?, ?, ?, ?, ?)`)
      .run('msg-seed-2', 'ch-aether-general', 'user-kael', 'Cast your vote for this week’s observatory watch focus:', pollId, now - 3600000 * 3, now - 3600000 * 3);

    db.prepare(`INSERT INTO messages (id, scope_type, scope_id, sender_id, content, created_at, updated_at) VALUES (?, 'channel', ?, ?, ?, ?, ?)`)
      .run('msg-seed-3', 'ch-horizon-general', 'user-kael', 'Welcome to Horizon Creative Lab — check the Wiki tab for synth guides or challenge someone to Chess in Mini-Games.', now - 3600000 * 4, now - 3600000 * 4);

    db.prepare(`INSERT INTO community_knowledge (id, community_id, author_id, category, title, content, link_url, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .run('know-1', comm1Id, 'user-mira', 'Guide', 'Aurora Visibility & Kp Index', 'Kp 3–4 brings low horizon arcs at high latitudes. Kp 6+ triggers overhead coronas and faster light motion. Toggle Reduced Motion in Settings anytime for calmer skies.', '', now - 86400000);

    const tomorrow = new Date(now + 86400000).toISOString().slice(0, 10);
    db.prepare(`INSERT INTO events (id, community_id, organizer_id, title, description, event_date, event_time, linked_channel_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run('evt-1', comm1Id, 'user-mira', 'Midnight Geomagnetic Watch', 'Live voice lounge skywatch tracking geomagnetic telemetry.', tomorrow, '22:00', 'ch-aether-lounge', now - 7200000);

    db.prepare(`INSERT INTO community_achievements (id, community_id, key, title, description, icon, unlocked_at) VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .run('ach-1', comm1Id, 'first_sanctuary', 'First Lantern Lit', 'Community established under the night sky', '🌌', now - 86400000 * 10);

    db.prepare(`INSERT INTO stories (id, user_id, media_type, media_url, text_content, bg_gradient, created_at, expires_at) VALUES (?, ?, 'image', ?, ?, ?, ?, ?)`)
      .run(
        'story-seed-1',
        'user-mira',
        '/src/assets/images/aurora_horizon_hero.jpg',
        'Clear night horizon — atmospheric luminescence rising.',
        'from-slate-950 via-emerald-950 to-indigo-950',
        now - 1800000,
        now + 86400000 - 1800000
      );
  }

  // Ensure designated administrator @spirituallymongolian exists
  const adminExists = db.prepare(`SELECT id FROM users WHERE LOWER(username) = 'spirituallymongolian'`).get() as any;
  if (!adminExists) {
    const adminId = 'user-admin-spirituallymongolian';
    const adminPasswordHash = hashPassword('password');

    db.prepare(`
      INSERT INTO users (id, username, email, password_hash, recovery_code_hash, role, status, presence, onboarding_completed, is_bot, created_at, last_active_at)
      VALUES (?, 'spirituallymongolian', '', ?, '', 'admin', 'active', 'online', 1, 0, ?, ?)
    `).run(adminId, adminPasswordHash, now, now);

    db.prepare(`
      INSERT INTO profiles (user_id, display_name, avatar_url, personality, bio, accent_color, profile_effect, music_title, music_artist, show_music, current_activity, show_activity)
      VALUES (?, 'Spiritually Mongolian', '/src/assets/images/avatar_voyager.jpg', '', 'Platform administrator in AURORA//NEXUS.', '#34d399', 'aurora_shimmer', '', '', 1, 'Overseeing the network', 1)
    `).run(adminId);

    db.prepare(`INSERT INTO user_preferences (user_id, theme) VALUES (?, 'deep_night')`).run(adminId);
    db.prepare(`INSERT INTO weather_preferences (user_id, location_enabled, fallback_condition, last_condition, last_updated_at) VALUES (?, 0, 'clear_night', 'clear_night', ?)`)
      .run(adminId, now);
    db.prepare(`INSERT OR IGNORE INTO music_profiles (user_id, is_public, show_presence, currently_playing_track_id, updated_at) VALUES (?, 1, 1, NULL, ?)`)
      .run(adminId, now);
  }

  // Ensure designated admin is member of default communities
  const adminUser = db.prepare(`SELECT id FROM users WHERE LOWER(username) = 'spirituallymongolian'`).get() as any;
  if (adminUser) {
    db.prepare(`INSERT OR IGNORE INTO music_profiles (user_id, is_public, show_presence, currently_playing_track_id, updated_at) VALUES (?, 1, 1, NULL, ?)`)
      .run(adminUser.id, now);
    for (const commId of ['comm-aether-observatory', 'comm-horizon-lab']) {
      const comm = db.prepare(`SELECT id FROM communities WHERE id = ?`).get(commId);
      if (comm) {
        const ownerRole = db.prepare(`SELECT id FROM community_roles WHERE community_id = ? AND position = 1 LIMIT 1`).get(commId) as any;
        db.prepare(`INSERT OR IGNORE INTO community_members (id, community_id, user_id, role_id, is_moderator, nickname, joined_at) VALUES (?, ?, ?, ?, 1, '', ?)`)
          .run(`cm-${commId}-admin`, commId, adminUser.id, ownerRole?.id || null, now);
      }
    }
  }
}
