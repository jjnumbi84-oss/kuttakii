import React, { useEffect, useState } from 'react';
import {
  Shield,
  X,
  EyeOff,
  CloudLightning,
  Users,
  Flag,
  Lock,
  FileText,
  AlertTriangle,
  Search,
  Sparkles,
  KeyRound,
  Copy,
  Check,
  Trash2,
  Image as ImageIcon,
  Phone,
  Clock,
} from 'lucide-react';
import { apiFetch } from '../../utils/api.ts';
import type { AtmosphereState, HydratedAuthSession, PresenceState, UserAccount } from '../../types/index.ts';

interface AdminControlBoardProps {
  currentUser: UserAccount;
  liveMetrics: any | null;
  atmosphere: AtmosphereState;
  onClose: () => void;
  onElevated: (session: Partial<HydratedAuthSession>) => void;
  onPresenceUpdated: (presence: PresenceState) => void;
}

type AdminTab = 'overview' | 'users' | 'reports' | 'private' | 'deleted' | 'media' | 'audit';

export const AdminControlBoard: React.FC<AdminControlBoardProps> = ({
  currentUser,
  liveMetrics,
  atmosphere,
  onClose,
  onElevated,
  onPresenceUpdated,
}) => {
  const [adminStatus, setAdminStatus] = useState<{ isAdmin: boolean; isConfigured: boolean; needsFirstRunClaim: boolean } | null>(null);
  const [passcode, setPasscode] = useState('');
  const [claimError, setClaimError] = useState<string | null>(null);

  const [tab, setTab] = useState<AdminTab>('overview');
  const [metrics, setMetrics] = useState<any>(liveMetrics);
  const [overview, setOverview] = useState<any>(null);
  const [users, setUsers] = useState<any[]>([]);
  const [recoveryRequests, setRecoveryRequests] = useState<any[]>([]);
  const [issuedCodeInfo, setIssuedCodeInfo] = useState<{ username: string; resetCode: string; expiresAt: number } | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [userFilter, setUserFilter] = useState('');
  const [reports, setReports] = useState<any[]>([]);
  const [privateConvs, setPrivateConvs] = useState<{ dms: any[]; groups: any[] }>({ dms: [], groups: [] });
  const [auditLogs, setAuditLogs] = useState<any[]>([]);

  // Destructive confirmation dialog
  const [confirmAction, setConfirmAction] = useState<{ user: any; action: string; label: string; description: string } | null>(null);
  const [actionReason, setActionReason] = useState('');

  // Privileged Private Conversation Inspector
  const [inspectTarget, setInspectTarget] = useState<{ scopeType: 'dm' | 'group'; scopeId: string; title: string } | null>(null);
  const [inspectReason, setInspectReason] = useState('');
  const [inspectedMessages, setInspectedMessages] = useState<any[] | null>(null);
  const [inspectError, setInspectError] = useState<string | null>(null);

  // Deleted Messages & Retention Inspector
  const [deletedReason, setDeletedReason] = useState('');
  const [deletedFilter, setDeletedFilter] = useState<'deleted_only' | 'all'>('deleted_only');
  const [deletedMessages, setDeletedMessages] = useState<any[] | null>(null);
  const [deletedError, setDeletedError] = useState<string | null>(null);
  const [retentionDays, setRetentionDays] = useState(30);
  const [retentionNote, setRetentionNote] = useState<string | null>(null);

  // Private Media Inspector
  const [mediaReason, setMediaReason] = useState('');
  const [mediaScopeFilter, setMediaScopeFilter] = useState<'all' | 'dm' | 'group'>('all');
  const [mediaItems, setMediaItems] = useState<any[] | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);

  // Atmosphere local slider
  const [auroraPct, setAuroraPct] = useState(atmosphere.auroraActivity);
  const [stormActive, setStormActive] = useState(atmosphere.worldStormActive);

  useEffect(() => {
    if (liveMetrics) setMetrics(liveMetrics);
  }, [liveMetrics]);

  useEffect(() => {
    setAuroraPct(atmosphere.auroraActivity);
    setStormActive(atmosphere.worldStormActive);
  }, [atmosphere]);

  const checkStatus = async () => {
    const st = await apiFetch('/api/auth/admin-status');
    setAdminStatus(st);
    if (st.isAdmin) loadAdminData();
  };

  const loadAdminData = async () => {
    try {
      const [mRes, oRes, uRes, rrRes, rRes, pRes, aRes] = await Promise.all([
        apiFetch('/api/admin/metrics'),
        apiFetch('/api/admin/overview'),
        apiFetch('/api/admin/users'),
        apiFetch('/api/admin/recovery-requests'),
        apiFetch('/api/admin/reports'),
        apiFetch('/api/admin/private-conversations'),
        apiFetch('/api/admin/audit-logs'),
      ]);
      setMetrics(mRes.metrics);
      setOverview(oRes);
      if (oRes?.retention?.deletedMessageRetentionDays) {
        setRetentionDays(oRes.retention.deletedMessageRetentionDays);
      }
      setUsers(uRes.users || []);
      setRecoveryRequests(rrRes.requests || []);
      setReports(rRes.reports || []);
      setPrivateConvs(pRes);
      setAuditLogs(aRes.logs || []);
    } catch {
      // handled by role gate
    }
  };

  useEffect(() => {
    checkStatus();
  }, [currentUser.role]);

  const handleClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    setClaimError(null);
    try {
      const res = await apiFetch('/api/auth/admin-claim', {
        method: 'POST',
        body: JSON.stringify({ passcode }),
      });
      onElevated(res);
      setPasscode('');
      await checkStatus();
    } catch (err: any) {
      setClaimError(err.message);
    }
  };

  const executeUserAction = async () => {
    if (!confirmAction) return;
    await apiFetch(`/api/admin/users/${confirmAction.user.id}/action`, {
      method: 'POST',
      body: JSON.stringify({ action: confirmAction.action, reason: actionReason || confirmAction.label }),
    });
    setConfirmAction(null);
    setActionReason('');
    loadAdminData();
  };

  const handleIssueResetCode = async (userId: string) => {
    const res = await apiFetch<{ resetCode: string; expiresAt: number; username: string }>(
      `/api/admin/users/${userId}/reset-code`,
      {
        method: 'POST',
        body: JSON.stringify({ reason: 'Administrator-assisted password recovery' }),
      }
    );
    setIssuedCodeInfo(res);
    setCopiedCode(false);
    loadAdminData();
  };

  const handleDismissRecovery = async (reqId: string) => {
    await apiFetch(`/api/admin/recovery-requests/${reqId}/dismiss`, { method: 'POST' });
    loadAdminData();
  };

  const handlePresence = async (presence: PresenceState) => {
    await apiFetch('/api/admin/presence', {
      method: 'POST',
      body: JSON.stringify({ presence }),
    });
    onPresenceUpdated(presence);
    loadAdminData();
  };

  const handleAtmosphereSave = async (nextStorm: boolean, nextAurora: number) => {
    setStormActive(nextStorm);
    setAuroraPct(nextAurora);
    await apiFetch('/api/admin/atmosphere', {
      method: 'POST',
      body: JSON.stringify({ auroraActivity: nextAurora, worldStormActive: nextStorm }),
    });
    loadAdminData();
  };

  const handleInspectPrivate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspectTarget) return;
    setInspectError(null);
    try {
      const res = await apiFetch('/api/admin/private-conversations/inspect', {
        method: 'POST',
        body: JSON.stringify({
          scopeType: inspectTarget.scopeType,
          scopeId: inspectTarget.scopeId,
          reason: inspectReason,
        }),
      });
      setInspectedMessages(res.messages || []);
      loadAdminData();
    } catch (err: any) {
      setInspectError(err.message);
    }
  };

  const handleInspectDeleted = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeletedError(null);
    try {
      const res = await apiFetch('/api/admin/deleted-messages/inspect', {
        method: 'POST',
        body: JSON.stringify({ reason: deletedReason, filter: deletedFilter }),
      });
      setDeletedMessages(res.messages || []);
      loadAdminData();
    } catch (err: any) {
      setDeletedError(err.message);
    }
  };

  const handleSaveRetention = async (purgeExpired: boolean) => {
    setRetentionNote(null);
    const res = await apiFetch<{ retention: { deletedMessageRetentionDays: number }; purgedCount: number }>('/api/admin/retention', {
      method: 'POST',
      body: JSON.stringify({ deletedMessageRetentionDays: retentionDays, purgeExpired }),
    });
    setRetentionNote(
      purgeExpired
        ? `Retention set to ${res.retention.deletedMessageRetentionDays} days. Purged ${res.purgedCount} expired records.`
        : `Retention policy updated to ${res.retention.deletedMessageRetentionDays} days.`
    );
    loadAdminData();
  };

  const handleInspectMedia = async (e: React.FormEvent) => {
    e.preventDefault();
    setMediaError(null);
    try {
      const res = await apiFetch('/api/admin/private-media/inspect', {
        method: 'POST',
        body: JSON.stringify({ reason: mediaReason, scopeFilter: mediaScopeFilter }),
      });
      setMediaItems(res.media || []);
      loadAdminData();
    } catch (err: any) {
      setMediaError(err.message);
    }
  };

  // Non-admin gate / first-run claim
  if (!adminStatus?.isAdmin && currentUser.role !== 'admin') {
    return (
      <div className="fixed inset-0 z-50 bg-[#040711]/95 backdrop-blur-2xl flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-3xl border border-indigo-400/25 bg-[#090e1c]/95 p-7 shadow-2xl space-y-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5 text-indigo-300">
              <Shield className="w-5 h-5" />
              <h2 className="text-base font-semibold text-white">Admin Command Access</h2>
            </div>
            <button onClick={onClose} className="text-slate-400 hover:text-white cursor-pointer"><X className="w-5 h-5" /></button>
          </div>
          <p className="text-xs text-slate-300 leading-relaxed">
            {adminStatus?.needsFirstRunClaim
              ? 'No administrator passcode is set yet. Enter a passphrase (min. 6 characters) to claim initial Administrator access for this AURORA//NEXUS deployment.'
              : 'Enter the server administrator passcode to verify privileged moderation access.'}
          </p>
          {claimError && (
            <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200">{claimError}</div>
          )}
          <form onSubmit={handleClaim} className="space-y-3">
            <input
              type="password"
              required
              minLength={6}
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              placeholder={adminStatus?.needsFirstRunClaim ? 'Create admin passcode (6+ chars)' : 'Enter admin passcode'}
              className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.05] border border-white/15 text-sm text-white focus:outline-none focus:border-indigo-400"
            />
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-indigo-400 hover:bg-indigo-300 text-slate-950 font-semibold text-xs cursor-pointer"
            >
              {adminStatus?.needsFirstRunClaim ? 'Claim Administrator Access' : 'Verify Admin Access'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const filteredUsers = users.filter(
    (u) =>
      u.username.toLowerCase().includes(userFilter.toLowerCase()) ||
      u.display_name.toLowerCase().includes(userFilter.toLowerCase())
  );

  return (
    <div className="fixed inset-0 z-50 bg-[#040711]/95 backdrop-blur-2xl flex flex-col overflow-hidden">
      {/* Command Header */}
      <header className="h-14 shrink-0 border-b border-indigo-400/20 bg-[#070c1a]/90 px-4 md:px-6 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Shield className="w-5 h-5 text-indigo-400" />
          <span className="font-display text-sm md:text-base font-semibold text-white">AURORA//NEXUS Admin Command Center</span>
        </div>

        <div className="flex items-center gap-3">
          <div className="hidden sm:flex items-center gap-2 text-xs">
            <EyeOff className="w-3.5 h-3.5 text-indigo-300" />
            <span className="text-slate-400">Admin Presence:</span>
            <select
              value={currentUser.presence}
              onChange={(e) => handlePresence(e.target.value as PresenceState)}
              className="px-2.5 py-1 rounded-lg bg-white/[0.06] border border-white/15 text-xs text-white cursor-pointer"
            >
              <option value="online" className="bg-slate-900">ONLINE</option>
              <option value="idle" className="bg-slate-900">IDLE</option>
              <option value="dnd" className="bg-slate-900">DO NOT DISTURB</option>
              <option value="invisible" className="bg-slate-900">INVISIBLE</option>
            </select>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-xs text-white inline-flex items-center gap-1.5 cursor-pointer"
          >
            <X className="w-4 h-4" />
            <span>Exit Console</span>
          </button>
        </div>
      </header>

      {/* Live Metrics Strip */}
      <div className="border-b border-white/[0.08] bg-black/30 px-4 md:px-6 py-3 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 shrink-0">
        {[
          { label: 'USERS ONLINE', val: metrics?.usersOnline ?? 0, tone: 'text-emerald-300' },
          { label: 'TOTAL USERS', val: metrics?.totalUsers ?? 0, tone: 'text-white' },
          { label: 'COMMUNITIES', val: metrics?.communities ?? 0, tone: 'text-white' },
          { label: 'ACTIVE CALLS', val: metrics?.activeCalls ?? 0, tone: 'text-sky-300' },
          { label: 'MESSAGES/MIN', val: metrics?.messagesPerMin ?? 0, tone: 'text-indigo-300' },
          { label: 'STORIES ACTIVE', val: metrics?.storiesActive ?? 0, tone: 'text-white' },
          { label: 'REPORTS OPEN', val: metrics?.reportsOpen ?? 0, tone: 'text-amber-300' },
        ].map((m) => (
          <div key={m.label} className="px-3 py-2 rounded-xl border border-white/[0.06] bg-white/[0.02]">
            <div className="text-[10px] font-semibold tracking-wider text-slate-400">{m.label}</div>
            <div className={`text-lg font-mono font-semibold tabular-nums mt-0.5 ${m.tone}`}>{m.val}</div>
          </div>
        ))}
      </div>

      {/* Navigation Tabs */}
      <div className="px-4 md:px-6 py-2.5 border-b border-white/[0.08] flex items-center gap-2 overflow-x-auto shrink-0">
        {[
          { id: 'overview', label: 'Platform Overview', icon: Sparkles },
          { id: 'users', label: `Users (${users.length})`, icon: Users },
          { id: 'reports', label: `Reports (${reports.filter((r) => r.status === 'OPEN' || r.status === 'REVIEWING').length})`, icon: Flag },
          { id: 'private', label: 'Private Conversations', icon: Lock },
          { id: 'deleted', label: 'Deleted Messages & Retention', icon: Trash2 },
          { id: 'media', label: 'Private Media Inspector', icon: ImageIcon },
          { id: 'audit', label: 'Immutable Audit Log', icon: FileText },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as AdminTab)}
              className={`px-3.5 py-2 rounded-xl text-xs font-medium inline-flex items-center gap-2 whitespace-nowrap transition-colors cursor-pointer ${
                tab === t.id ? 'bg-indigo-500/20 text-indigo-200 border border-indigo-400/30' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto p-4 md:p-6">
        {tab === 'overview' && (
          <div className="max-w-6xl space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="p-6 rounded-2xl border border-white/10 bg-white/[0.03] space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                    <CloudLightning className="w-4 h-4 text-indigo-400" />
                    Global Atmospheric Events
                  </h3>
                  <span className="text-xs font-mono text-indigo-300">{stormActive ? 'WORLD STORM ACTIVE' : 'CALM SKY'}</span>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Synchronize Aurora surges or trigger a global World Storm across connected users (users can opt out in personal accessibility settings).
                </p>

                <div>
                  <div className="flex justify-between text-xs text-slate-300 mb-1.5">
                    <span>Global Aurora Activity</span>
                    <span className="font-mono">{auroraPct}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={auroraPct}
                    onChange={(e) => setAuroraPct(Number(e.target.value))}
                    onMouseUp={() => handleAtmosphereSave(stormActive, auroraPct)}
                    onTouchEnd={() => handleAtmosphereSave(stormActive, auroraPct)}
                    className="w-full"
                  />
                </div>

                <div className="flex items-center justify-between pt-2">
                  <button
                    type="button"
                    onClick={() => handleAtmosphereSave(!stormActive, stormActive ? 34 : 88)}
                    className={`px-4 py-2.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                      stormActive ? 'bg-rose-500/20 text-rose-200 border border-rose-500/30' : 'bg-indigo-400 text-slate-950'
                    }`}
                  >
                    {stormActive ? 'End World Storm' : 'Trigger World Storm'}
                  </button>
                </div>
              </div>

              <div className="p-6 rounded-2xl border border-white/10 bg-white/[0.03] space-y-3">
                <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                  <EyeOff className="w-4 h-4 text-indigo-400" />
                  Admin Invisible Presence
                </h3>
                <p className="text-xs text-slate-400 leading-relaxed">
                  When set to Invisible, normal users see your account as offline while you retain full access to the application and remain visible inside this Admin Command Center.
                </p>
                <div className="grid grid-cols-2 gap-2 pt-2">
                  {(['online', 'idle', 'dnd', 'invisible'] as PresenceState[]).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => handlePresence(p)}
                      className={`py-2 px-3 rounded-xl border text-xs font-medium uppercase cursor-pointer ${
                        currentUser.presence === p
                          ? 'border-indigo-400 bg-indigo-500/20 text-white'
                          : 'border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/[0.08]'
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {overview && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Communities Overview */}
                <div className="p-5 rounded-2xl border border-white/10 bg-white/[0.02] space-y-3">
                  <div className="text-xs font-semibold text-white">Communities ({overview.communities?.length || 0})</div>
                  <div className="space-y-2 max-h-56 overflow-y-auto">
                    {(overview.communities || []).map((c: any) => (
                      <div key={c.id} className="p-2.5 rounded-xl bg-black/30 border border-white/[0.06] flex items-center justify-between text-xs">
                        <div>
                          <div className="font-medium text-white">{c.name}</div>
                          <div className="text-[11px] text-slate-400">
                            Owner @{c.owner_username} · Code {c.invite_code} · AI {c.ai_assistant_enabled ? 'ON' : 'OFF'}
                          </div>
                        </div>
                        <span className="font-mono text-emerald-300">{c.member_count}m / {c.channel_count}ch</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Groups & Active Calls */}
                <div className="p-5 rounded-2xl border border-white/10 bg-white/[0.02] space-y-4">
                  <div>
                    <div className="text-xs font-semibold text-white mb-2">Private Groups ({overview.groups?.length || 0})</div>
                    <div className="space-y-1.5 max-h-28 overflow-y-auto">
                      {(overview.groups || []).length === 0 ? (
                        <p className="text-xs text-slate-400">No group chats created yet.</p>
                      ) : (
                        overview.groups.map((g: any) => (
                          <div key={g.id} className="p-2 rounded-xl bg-black/30 text-xs flex justify-between">
                            <span className="text-white">{g.name} (@{g.owner_username})</span>
                            <span className="font-mono text-slate-400">{g.member_count} members</span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                  <div className="pt-2 border-t border-white/10">
                    <div className="text-xs font-semibold text-white mb-2 flex items-center gap-1.5">
                      <Phone className="w-3.5 h-3.5 text-sky-400" />
                      <span>Active Calls ({overview.activeCalls?.length || 0})</span>
                    </div>
                    {(overview.activeCalls || []).length === 0 ? (
                      <p className="text-xs text-slate-400">No active voice or video calls right now.</p>
                    ) : (
                      overview.activeCalls.map((c: any) => (
                        <div key={c.id} className="p-2 rounded-xl bg-black/30 text-xs flex justify-between">
                          <span className="text-white capitalize">{c.call_type} · {c.scope_type} (by @{c.caller_username})</span>
                          <span className="font-mono text-sky-300">{c.participant_count} live</span>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Active Stories */}
                <div className="p-5 rounded-2xl border border-white/10 bg-white/[0.02] space-y-3">
                  <div className="text-xs font-semibold text-white">Active 24h Stories ({overview.activeStories?.length || 0})</div>
                  <div className="space-y-2 max-h-52 overflow-y-auto">
                    {(overview.activeStories || []).map((s: any) => (
                      <div key={s.id} className="p-2.5 rounded-xl bg-black/30 border border-white/[0.06] flex items-center justify-between text-xs gap-2">
                        <div className="min-w-0">
                          <div className="font-medium text-white truncate">
                            {s.display_name} (@{s.username}) · <span className="uppercase text-emerald-300">{s.media_type}</span>
                          </div>
                          <div className="text-[11px] text-slate-400 truncate">{s.text_content || s.media_url}</div>
                        </div>
                        <span className="font-mono text-[10px] text-slate-400 shrink-0">
                          {new Date(s.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Recent Account Activity */}
                <div className="p-5 rounded-2xl border border-white/10 bg-white/[0.02] space-y-3">
                  <div className="text-xs font-semibold text-white">Recent Account Activity</div>
                  <div className="space-y-1.5 max-h-52 overflow-y-auto">
                    {(overview.recentActivity || []).map((a: any) => (
                      <div key={a.id} className="p-2 rounded-xl bg-black/30 text-xs flex items-center justify-between">
                        <div>
                          <span className="text-white font-medium">{a.display_name}</span>{' '}
                          <span className="text-slate-400 font-mono">@{a.username}</span>
                        </div>
                        <span className="font-mono text-[10px] text-slate-400">
                          {new Date(a.last_active_at).toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'users' && (
          <div className="space-y-5">
            {issuedCodeInfo && (
              <div className="p-4 rounded-2xl border border-emerald-400/35 bg-emerald-500/10 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="text-xs font-semibold text-emerald-200 flex items-center gap-2">
                    <KeyRound className="w-4 h-4 text-emerald-300" />
                    <span>One-Time Password Reset Code Issued for @{issuedCodeInfo.username}</span>
                  </div>
                  <p className="text-[11px] text-slate-300">
                    Share this single-use code securely with the user. It expires in 24 hours and is logged in the audit log.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <code className="px-3 py-1.5 rounded-lg bg-black/50 border border-white/15 font-mono text-sm text-emerald-300 select-all">
                    {issuedCodeInfo.resetCode}
                  </code>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(issuedCodeInfo.resetCode).catch(() => {});
                      setCopiedCode(true);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs text-white inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedCode ? 'Copied' : 'Copy'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIssuedCodeInfo(null)}
                    className="text-slate-400 hover:text-white p-1 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {recoveryRequests.filter((r) => r.status === 'PENDING' || r.status === 'CODE_ISSUED').length > 0 && (
              <div className="p-4 rounded-2xl border border-indigo-400/25 bg-indigo-500/[0.06] space-y-3">
                <div className="text-xs font-semibold text-indigo-200 flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-indigo-300" />
                  <span>Password Recovery Requests</span>
                </div>
                <div className="space-y-2">
                  {recoveryRequests
                    .filter((r) => r.status === 'PENDING' || r.status === 'CODE_ISSUED')
                    .map((req) => (
                      <div
                        key={req.id}
                        className="p-3 rounded-xl bg-black/30 border border-white/10 flex flex-wrap items-center justify-between gap-3 text-xs"
                      >
                        <div>
                          <div className="font-medium text-white">
                            {req.display_name} <span className="text-slate-400">(@{req.username})</span> ·{' '}
                            <span className={req.status === 'PENDING' ? 'text-amber-300' : 'text-emerald-300'}>
                              {req.status}
                            </span>
                          </div>
                          {req.note && <div className="text-[11px] text-slate-300 mt-0.5">Note: {req.note}</div>}
                          <div className="text-[10px] text-slate-500 mt-0.5">
                            Requested {new Date(req.created_at).toLocaleString()}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleIssueResetCode(req.user_id)}
                            className="px-3 py-1.5 rounded-lg bg-indigo-400 hover:bg-indigo-300 text-slate-950 font-semibold cursor-pointer"
                          >
                            Issue Reset Code
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDismissRecovery(req.id)}
                            className="px-3 py-1.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.15] text-slate-300 cursor-pointer"
                          >
                            Dismiss
                          </button>
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            )}

            <div className="relative max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={userFilter}
                onChange={(e) => setUserFilter(e.target.value)}
                placeholder="Filter users by display name or @username..."
                className="w-full pl-9 pr-4 py-2 rounded-xl bg-white/[0.04] border border-white/10 text-xs text-white"
              />
            </div>

            <div className="overflow-x-auto rounded-2xl border border-white/10 bg-white/[0.02]">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-white/10 text-slate-400">
                  <tr>
                    <th className="py-3 px-4 font-medium">User</th>
                    <th className="py-3 px-4 font-medium">Presence</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                    <th className="py-3 px-4 font-medium">Sessions</th>
                    <th className="py-3 px-4 font-medium">Communities</th>
                    <th className="py-3 px-4 font-medium">Reports</th>
                    <th className="py-3 px-4 font-medium text-right">Controls</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {filteredUsers.map((u) => (
                    <tr key={u.id} className="hover:bg-white/[0.03]">
                      <td className="py-3 px-4">
                        <div className="font-medium text-white">
                          {u.display_name} {u.role === 'admin' ? '· Admin' : ''}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          @{u.username} · Joined {new Date(u.created_at).toLocaleDateString()}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono capitalize text-slate-300">{u.effectivePresence}</td>
                      <td className="py-3 px-4 capitalize">
                        <span className={u.status === 'active' ? 'text-emerald-300' : 'text-rose-300'}>{u.status}</span>
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-300">{u.activeSessions?.length || 0}</td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-300">{u.memberships?.length || 0}</td>
                      <td className="py-3 px-4 font-mono tabular-nums text-amber-300">{u.reportCount}</td>
                      <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleIssueResetCode(u.id)}
                          className="px-2.5 py-1 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-200 cursor-pointer"
                        >
                          Issue Reset Code
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmAction({
                              user: u,
                              action: 'force_logout',
                              label: 'Force Logout',
                              description: `Revoke all active sessions for @${u.username}?`,
                            })
                          }
                          className="px-2.5 py-1 rounded-lg bg-white/[0.07] hover:bg-white/[0.15] text-slate-200 cursor-pointer"
                        >
                          Force Logout
                        </button>
                        {u.status === 'active' ? (
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmAction({
                                user: u,
                                action: 'suspend',
                                label: 'Suspend User',
                                description: `Suspend @${u.username} and terminate all active sessions?`,
                              })
                            }
                            className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 cursor-pointer"
                          >
                            Suspend
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmAction({
                                user: u,
                                action: 'restore',
                                label: 'Restore User',
                                description: `Restore account access for @${u.username}?`,
                              })
                            }
                            className="px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 cursor-pointer"
                          >
                            Restore
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmAction({
                              user: u,
                              action: 'remove',
                              label: 'Remove Account',
                              description: `Remove this account? This action will disable @${u.username}'s access.`,
                            })
                          }
                          className="px-2.5 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 cursor-pointer"
                        >
                          Remove
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'reports' && (
          <div className="space-y-3 max-w-4xl">
            {reports.length === 0 ? (
              <p className="text-xs text-slate-400">No reports submitted.</p>
            ) : (
              reports.map((r) => (
                <div key={r.id} className="p-4 rounded-2xl border border-white/10 bg-white/[0.03] space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-semibold text-white">
                      {r.entity_type.toUpperCase()} Report · <span className="text-amber-300">{r.status}</span>
                    </div>
                    <div className="text-[11px] font-mono text-slate-400">
                      Reported by {r.reporter_name} · {new Date(r.created_at).toLocaleString()}
                    </div>
                  </div>
                  <p className="text-xs text-slate-200">Reason: {r.reason}</p>
                  {r.entityPreview && (
                    <div className="p-3 rounded-xl bg-black/35 border border-white/[0.08] text-xs text-slate-300">
                      Context: {JSON.stringify(r.entityPreview)}
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2 pt-1">
                    {r.status === 'OPEN' && (
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/admin/reports/${r.id}/action`, {
                            method: 'POST',
                            body: JSON.stringify({ action: 'review', note: 'Moved to Reviewing status' }),
                          });
                          loadAdminData();
                        }}
                        className="px-3 py-1.5 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-200 text-xs cursor-pointer"
                      >
                        Mark Reviewing
                      </button>
                    )}
                    {['message', 'story', 'community'].includes(r.entity_type) && (
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/admin/reports/${r.id}/action`, {
                            method: 'POST',
                            body: JSON.stringify({ action: 'remove_content', note: 'Removed via moderation queue' }),
                          });
                          loadAdminData();
                        }}
                        className="px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 text-xs cursor-pointer"
                      >
                        Remove Content
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/admin/reports/${r.id}/action`, {
                          method: 'POST',
                          body: JSON.stringify({ action: 'warn_user', note: 'Official moderation warning issued' }),
                        });
                        loadAdminData();
                      }}
                      className="px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 text-xs cursor-pointer"
                    >
                      Warn User
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/admin/reports/${r.id}/action`, {
                          method: 'POST',
                          body: JSON.stringify({ action: 'resolve', note: 'Reviewed and resolved' }),
                        });
                        loadAdminData();
                      }}
                      className="px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 text-xs cursor-pointer"
                    >
                      Resolve
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/admin/reports/${r.id}/action`, {
                          method: 'POST',
                          body: JSON.stringify({ action: 'dismiss', note: 'Dismissed' }),
                        });
                        loadAdminData();
                      }}
                      className="px-3 py-1.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.14] text-slate-300 text-xs cursor-pointer"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'private' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 space-y-4">
              <div className="p-4 rounded-2xl border border-indigo-400/25 bg-indigo-500/[0.06] text-xs text-indigo-200 leading-relaxed">
                Privileged moderation access to private DMs and Groups is logged immutably in the Admin Audit Log with your identity, target conversation, timestamp, and stated reason.
              </div>

              <div>
                <div className="text-xs font-semibold text-slate-300 mb-2">Direct Message Threads ({privateConvs.dms.length})</div>
                <div className="space-y-1.5">
                  {privateConvs.dms.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => {
                        setInspectTarget({ scopeType: 'dm', scopeId: d.id, title: `${d.u1_display} ↔ ${d.u2_display}` });
                        setInspectedMessages(null);
                      }}
                      className="w-full p-3 rounded-xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.07] text-left text-xs text-white cursor-pointer"
                    >
                      {d.u1_display} (@{d.u1_name}) ↔ {d.u2_display} (@{d.u2_name})
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-xs font-semibold text-slate-300 mb-2">Private Group Conversations ({privateConvs.groups.length})</div>
                <div className="space-y-1.5">
                  {privateConvs.groups.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => {
                        setInspectTarget({ scopeType: 'group', scopeId: g.id, title: `Group: ${g.name}` });
                        setInspectedMessages(null);
                      }}
                      className="w-full p-3 rounded-xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.07] text-left text-xs text-white cursor-pointer"
                    >
                      {g.name} · {g.member_count} members
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="lg:col-span-7 p-5 rounded-2xl border border-white/10 bg-white/[0.02] space-y-4">
              {!inspectTarget ? (
                <p className="text-xs text-slate-400">Select a DM or Group thread on the left to authorize moderation inspection.</p>
              ) : (
                <>
                  <h3 className="text-sm font-semibold text-white">{inspectTarget.title}</h3>
                  <form onSubmit={handleInspectPrivate} className="space-y-2.5">
                    <label className="block text-xs text-slate-300">Mandatory Audit Reason</label>
                    <div className="flex gap-2">
                      <input
                        required
                        minLength={5}
                        value={inspectReason}
                        onChange={(e) => setInspectReason(e.target.value)}
                        placeholder="e.g. Investigating safety report #42"
                        className="flex-1 px-3 py-2 rounded-xl bg-white/[0.05] border border-white/15 text-xs text-white"
                      />
                      <button type="submit" className="px-4 py-2 rounded-xl bg-indigo-400 text-slate-950 font-semibold text-xs cursor-pointer">
                        Log &amp; Inspect
                      </button>
                    </div>
                    {inspectError && <p className="text-xs text-rose-300">{inspectError}</p>}
                  </form>

                  {inspectedMessages && (
                    <div className="max-h-96 overflow-y-auto space-y-2 pt-3 border-t border-white/10">
                      {inspectedMessages.length === 0 ? (
                        <p className="text-xs text-slate-400">No messages in this conversation.</p>
                      ) : (
                        inspectedMessages.map((m) => (
                          <div key={m.id} className="p-2.5 rounded-xl bg-black/30 text-xs space-y-1">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-slate-400">
                              <div className="flex items-center gap-2">
                                <span className="font-medium text-indigo-300">{m.sender?.displayName || 'User'}</span>
                                <span
                                  className={`px-1.5 py-0.5 rounded font-mono text-[9px] ${
                                    m.isDeleted ? 'bg-rose-500/20 text-rose-300' : 'bg-emerald-500/20 text-emerald-300'
                                  }`}
                                >
                                  {m.isDeleted ? 'DELETED MESSAGE' : 'ACTIVE MESSAGE'}
                                </span>
                              </div>
                              <span className="font-mono text-[10px]">{new Date(m.createdAt).toLocaleString()}</span>
                            </div>
                            <div className="text-slate-200">{m.content || m.gifUrl || '[attachment]'}</div>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        )}

        {tab === 'deleted' && (
          <div className="max-w-5xl space-y-6">
            {/* Retention Policy Config */}
            <div className="p-5 rounded-2xl border border-white/10 bg-white/[0.03] flex flex-wrap items-end justify-between gap-4">
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                  <Clock className="w-4 h-4 text-indigo-400" />
                  Deleted Message Retention Policy
                </h3>
                <p className="text-xs text-slate-400">
                  Deleted messages preserve original text and media metadata for moderation audit while hiding them from regular users.
                </p>
                {retentionNote && <p className="text-xs text-emerald-300">{retentionNote}</p>}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="text-xs text-slate-300">Retention Days:</label>
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={retentionDays}
                  onChange={(e) => setRetentionDays(Number(e.target.value))}
                  className="w-20 px-2.5 py-1.5 rounded-lg bg-white/[0.05] border border-white/15 text-xs text-white font-mono"
                />
                <button
                  type="button"
                  onClick={() => handleSaveRetention(false)}
                  className="px-3 py-1.5 rounded-lg bg-indigo-400 text-slate-950 font-semibold text-xs cursor-pointer"
                >
                  Save Retention
                </button>
                <button
                  type="button"
                  onClick={() => handleSaveRetention(true)}
                  className="px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 text-xs cursor-pointer"
                >
                  Purge Expired
                </button>
              </div>
            </div>

            {/* Deleted Messages Audit Form */}
            <div className="p-5 rounded-2xl border border-white/10 bg-white/[0.02] space-y-4">
              <form onSubmit={handleInspectDeleted} className="flex flex-wrap gap-2.5 items-center">
                <select
                  value={deletedFilter}
                  onChange={(e) => setDeletedFilter(e.target.value as any)}
                  className="px-3 py-2 rounded-xl bg-white/[0.05] border border-white/15 text-xs text-white"
                >
                  <option value="deleted_only" className="bg-slate-900">Deleted Messages Only</option>
                  <option value="all" className="bg-slate-900">All Messages (Active + Deleted)</option>
                </select>
                <input
                  required
                  minLength={5}
                  value={deletedReason}
                  onChange={(e) => setDeletedReason(e.target.value)}
                  placeholder="Mandatory audit reason (5+ chars)..."
                  className="flex-1 min-w-[220px] px-3 py-2 rounded-xl bg-white/[0.05] border border-white/15 text-xs text-white"
                />
                <button type="submit" className="px-4 py-2 rounded-xl bg-indigo-400 text-slate-950 font-semibold text-xs cursor-pointer">
                  Inspect Messages
                </button>
              </form>
              {deletedError && <p className="text-xs text-rose-300">{deletedError}</p>}

              {deletedMessages && (
                <div className="space-y-2 max-h-[440px] overflow-y-auto pt-2 border-t border-white/10">
                  {deletedMessages.length === 0 ? (
                    <p className="text-xs text-slate-400">No messages matched the current filter.</p>
                  ) : (
                    deletedMessages.map((m) => (
                      <div key={m.id} className="p-3 rounded-xl bg-black/35 border border-white/[0.06] text-xs space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-white">{m.sender?.displayName || 'Unknown'}</span>
                            <span className="font-mono text-[10px] text-slate-400">@{m.sender?.username}</span>
                            <span
                              className={`px-1.5 py-0.5 rounded font-mono text-[9px] ${
                                m.isDeleted ? 'bg-rose-500/20 text-rose-300' : 'bg-emerald-500/20 text-emerald-300'
                              }`}
                            >
                              {m.isDeleted ? 'DELETED MESSAGE' : 'ACTIVE MESSAGE'}
                            </span>
                            <span className="text-[10px] font-mono text-slate-400">{m.scopeType}:{m.scopeId.slice(0, 12)}</span>
                          </div>
                          <span className="font-mono text-[10px] text-slate-400">
                            {m.deletedAt ? `Deleted ${new Date(m.deletedAt).toLocaleString()}` : new Date(m.createdAt).toLocaleString()}
                          </span>
                        </div>
                        <div className="text-slate-200">{m.content || m.gifUrl || '[attachment]'}</div>
                        {m.attachments?.length > 0 && (
                          <div className="text-[11px] text-emerald-300">
                            Attachments: {m.attachments.map((a: any) => a.file_name).join(', ')}
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'media' && (
          <div className="max-w-5xl space-y-4">
            <div className="p-4 rounded-2xl border border-indigo-400/25 bg-indigo-500/[0.06] text-xs text-indigo-200">
              Audit private DM and Group attachments or GIFs. Every query requires a stated reason and is recorded in the Immutable Audit Log.
            </div>

            <form onSubmit={handleInspectMedia} className="flex flex-wrap gap-2.5 items-center">
              <select
                value={mediaScopeFilter}
                onChange={(e) => setMediaScopeFilter(e.target.value as any)}
                className="px-3 py-2 rounded-xl bg-white/[0.05] border border-white/15 text-xs text-white"
              >
                <option value="all" className="bg-slate-900">All Private Threads (DM + Group)</option>
                <option value="dm" className="bg-slate-900">Direct Messages Only</option>
                <option value="group" className="bg-slate-900">Group Chats Only</option>
              </select>
              <input
                required
                minLength={5}
                value={mediaReason}
                onChange={(e) => setMediaReason(e.target.value)}
                placeholder="Mandatory audit reason (5+ chars)..."
                className="flex-1 min-w-[220px] px-3 py-2 rounded-xl bg-white/[0.05] border border-white/15 text-xs text-white"
              />
              <button type="submit" className="px-4 py-2 rounded-xl bg-indigo-400 text-slate-950 font-semibold text-xs cursor-pointer">
                Inspect Private Media
              </button>
            </form>
            {mediaError && <p className="text-xs text-rose-300">{mediaError}</p>}

            {mediaItems && (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {mediaItems.length === 0 ? (
                  <p className="text-xs text-slate-400 col-span-full">No private media items found.</p>
                ) : (
                  mediaItems.map((item) => (
                    <div key={item.id} className="p-3.5 rounded-2xl border border-white/10 bg-white/[0.03] space-y-2 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-white truncate">
                          {item.senderName} (@{item.senderUsername})
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded font-mono text-[9px] ${
                            item.isDeleted ? 'bg-rose-500/20 text-rose-300' : 'bg-emerald-500/20 text-emerald-300'
                          }`}
                        >
                          {item.isDeleted ? 'DELETED' : 'ACTIVE'}
                        </span>
                      </div>
                      <div className="text-[10px] font-mono text-slate-400">
                        {item.scopeType.toUpperCase()} · {new Date(item.createdAt).toLocaleString()}
                      </div>
                      {item.mimeType?.startsWith('image/') && !String(item.fileUrl).startsWith('sticker://') ? (
                        <img src={item.fileUrl} alt={item.fileName} className="w-full h-36 object-cover rounded-xl border border-white/10" />
                      ) : item.mimeType?.startsWith('video/') ? (
                        <video src={item.fileUrl} controls className="w-full h-36 rounded-xl bg-black" />
                      ) : item.mimeType?.startsWith('audio/') ? (
                        <audio src={item.fileUrl} controls className="w-full" />
                      ) : (
                        <div className="p-3 rounded-xl bg-black/40 border border-white/10 text-emerald-300 truncate">
                          {item.fileName} ({item.fileUrl})
                        </div>
                      )}
                      {item.contextText && <p className="text-[11px] text-slate-300 line-clamp-2">{item.contextText}</p>}
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        )}

        {tab === 'audit' && (
          <div className="overflow-x-auto rounded-2xl border border-white/10 bg-white/[0.02]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/10 text-slate-400">
                <tr>
                  <th className="py-3 px-4 font-medium">Timestamp</th>
                  <th className="py-3 px-4 font-medium">Admin</th>
                  <th className="py-3 px-4 font-medium">Action</th>
                  <th className="py-3 px-4 font-medium">Target</th>
                  <th className="py-3 px-4 font-medium">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {auditLogs.map((l) => (
                  <tr key={l.id}>
                    <td className="py-2.5 px-4 font-mono text-[11px] text-slate-400 whitespace-nowrap">
                      {new Date(l.created_at).toLocaleString()}
                    </td>
                    <td className="py-2.5 px-4 text-white">@{l.admin_username}</td>
                    <td className="py-2.5 px-4 font-mono text-indigo-300">{l.action_type}</td>
                    <td className="py-2.5 px-4 text-slate-300">
                      {l.target_type}:{l.target_id.slice(0, 14)}
                    </td>
                    <td className="py-2.5 px-4 text-slate-200">{l.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Confirmation Modal */}
      {confirmAction && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl border border-rose-500/30 bg-[#090e1c]/95 p-6 space-y-4">
            <div className="flex items-center gap-2.5 text-rose-300">
              <AlertTriangle className="w-5 h-5" />
              <h3 className="text-sm font-semibold text-white">{confirmAction.label}</h3>
            </div>
            <p className="text-xs text-slate-300">{confirmAction.description}</p>
            <input
              value={actionReason}
              onChange={(e) => setActionReason(e.target.value)}
              placeholder="Audit reason (optional)"
              className="w-full px-3 py-2 rounded-xl bg-white/[0.05] border border-white/10 text-xs text-white"
            />
            <div className="flex gap-2 justify-end">
              <button type="button" onClick={() => setConfirmAction(null)} className="px-4 py-2 rounded-xl bg-white/10 text-xs text-white cursor-pointer">
                Cancel
              </button>
              <button type="button" onClick={executeUserAction} className="px-4 py-2 rounded-xl bg-rose-500 text-white font-semibold text-xs cursor-pointer">
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
