export type PresenceState = 'online' | 'idle' | 'dnd' | 'offline' | 'invisible';
export type WeatherCondition = 'clear_night' | 'cloudy' | 'rain' | 'heavy_rain' | 'thunderstorm' | 'snow';

export interface UserAccount {
  id: string;
  username: string;
  role: 'user' | 'admin';
  status: 'active' | 'suspended' | 'disabled';
  presence: PresenceState;
  onboarding_completed: number;
  created_at: number;
  last_active_at: number;
}

export interface UserProfile {
  user_id: string;
  display_name: string;
  avatar_url: string;
  bio: string;
  accent_color: string;
  profile_effect: string;
  current_activity: string;
  show_activity: number;
}

export interface MusicTrack {
  id: string;
  position: number;
  title: string;
  artist: string;
  audioUrl: string;
  durationSec: number;
  rightsConfirmed: boolean;
  createdAt: number;
}

export interface MusicProfile {
  isPublic: boolean;
  showPresence: boolean;
  currentlyPlayingTrackId: string | null;
  tracks: MusicTrack[];
}

export interface UserPreferences {
  user_id: string;
  theme: string;
  bg_intensity: number;
  aurora_intensity: number;
  particle_effects: number;
  animation_intensity: number;
  weather_effects_enabled: number;
  rain_effects: number;
  thunder_effects: number;
  lightning_effects: number;
  ambience_enabled: number;
  reduced_motion: number;
  low_perf_mode: number;
  text_size: 'sm' | 'md' | 'lg';
  high_contrast: number;
  master_volume: number;
  ambient_volume: number;
  message_volume: number;
  notification_volume: number;
  message_sound: string;
  mention_sound: string;
  call_sound: string;
  notification_sound: string;
  ambient_sound: string;
  dm_privacy: 'everyone' | 'friends' | 'none';
  friend_req_privacy: 'everyone' | 'none';
  presence_privacy: 'everyone' | 'friends' | 'nobody';
  story_privacy: 'everyone' | 'friends';
  mention_privacy: 'everyone' | 'friends';
  call_privacy: 'everyone' | 'friends' | 'none';
}

export interface WeatherPreferences {
  user_id: string;
  location_enabled: number;
  fallback_condition: WeatherCondition;
  last_condition: WeatherCondition;
  last_temp_c: number | null;
  last_updated_at: number | null;
}

export interface HydratedAuthSession {
  token?: string;
  sessionId: string;
  user: UserAccount;
  profile: UserProfile;
  preferences: UserPreferences;
  weather: WeatherPreferences;
  musicProfile?: MusicProfile;
}

export interface Channel {
  id: string;
  community_id: string;
  category: string;
  name: string;
  type: 'text' | 'voice' | 'video' | 'games' | 'knowledge' | 'events';
  topic: string;
  position: number;
}

export interface Community {
  id: string;
  owner_id: string;
  name: string;
  description: string;
  icon_url: string;
  banner_url: string;
  accent_color: string;
  welcome_message: string;
  rules: string;
  invite_code: string;
  background_overlay: string;
  custom_sound: string;
  ai_assistant_enabled: number;
  message_effects_enabled: number;
  games_enabled: number;
  customEmojis: string[];
  triggerEffects: Record<string, string>;
  my_nickname: string;
  my_avatar_url: string;
  my_is_moderator: number;
  memberCount: number;
  channels: Channel[];
}

export interface CommunityMember {
  userId: string;
  username: string;
  isBot?: boolean;
  isModerator: boolean;
  roleName: string;
  roleColor: string;
  displayName: string;
  globalDisplayName: string;
  avatarUrl: string;
  accentColor: string;
  presence: PresenceState;
  activity: string;
}

export interface MessageAttachment {
  id: string;
  file_url: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
}

export interface PollOption {
  label: string;
  count: number;
  votedByMe: boolean;
}

export interface PollData {
  id: string;
  question: string;
  allowMultiple: boolean;
  isAnonymous: boolean;
  isClosed: boolean;
  creatorId: string;
  options: PollOption[];
  totalVotes: number;
}

export interface ChatMessage {
  id: string;
  scopeType: 'channel' | 'dm' | 'group';
  scopeId: string;
  content: string;
  gifUrl: string;
  effectTrigger: string;
  mentions: string[];
  isEdited: boolean;
  isDeleted: boolean;
  deletedAt?: number | null;
  isRead?: boolean;
  createdAt: number;
  updatedAt: number;
  sender: {
    id: string;
    username: string;
    isBot?: boolean;
    displayName: string;
    globalDisplayName: string;
    avatarUrl: string;
    accentColor: string;
  } | null;
  replyTo: { id: string; senderName: string; content: string } | null;
  poll: PollData | null;
  attachments: MessageAttachment[];
  reactions: { emoji: string; count: number; byMe: boolean }[];
}

export interface StoryItem {
  id: string;
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string;
  accentColor: string;
  mediaType: 'image' | 'video' | 'audio' | 'text' | 'gif';
  mediaUrl: string;
  textContent: string;
  bgGradient: string;
  mentions: string[];
  createdAt: number;
  expiresAt: number;
  viewedByMe: boolean;
  viewCount: number;
  viewers: { viewer_id: string; viewed_at: number; username: string; display_name: string; avatar_url: string }[];
  reactions: { id: string; user_id: string; username: string; display_name: string; emoji: string; reply_text: string; created_at: number }[];
}

export interface AtmosphereState {
  auroraActivity: number;
  worldStormActive: boolean;
}

export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  body: string;
  link_scope_type: string;
  link_scope_id: string;
  is_read: number;
  created_at: number;
}

export interface CallParticipant {
  call_id: string;
  user_id: string;
  username: string;
  display_name: string;
  avatar_url: string;
  muted: number;
  video_on: number;
  screen_sharing: number;
}

export interface ActiveCall {
  id: string;
  scope_type: 'dm' | 'group' | 'channel';
  scope_id: string;
  caller_id: string;
  call_type: 'voice' | 'video';
  status: string;
  started_at: number;
  participants: CallParticipant[];
}
