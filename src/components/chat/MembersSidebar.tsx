import React from 'react';
import { Shield, UserMinus } from 'lucide-react';
import { apiFetch } from '../../utils/api.ts';
import type { Community, CommunityMember, UserAccount } from '../../types/index.ts';

interface MembersSidebarProps {
  community: Community;
  members: CommunityMember[];
  currentUser: UserAccount;
  onSelectUser: (userId: string) => void;
  onRefreshMembers: () => void;
}

const PRESENCE_DOT: Record<string, string> = {
  online: 'bg-emerald-400',
  idle: 'bg-amber-400',
  dnd: 'bg-rose-400',
  offline: 'bg-slate-500',
  invisible: 'bg-indigo-400',
};

export const MembersSidebar: React.FC<MembersSidebarProps> = ({
  community,
  members,
  currentUser,
  onSelectUser,
  onRefreshMembers,
}) => {
  const online = members.filter((m) => m.presence === 'online' || m.presence === 'dnd');
  const idle = members.filter((m) => m.presence === 'idle');
  const offline = members.filter((m) => m.presence === 'offline' || m.presence === 'invisible');

  const canManage = community.owner_id === currentUser.id || Boolean(community.my_is_moderator) || currentUser.role === 'admin';

  const handleMemberAction = async (targetId: string, action: 'kick' | 'toggle_mod') => {
    await apiFetch(`/api/communities/${community.id}/members/${targetId}`, {
      method: 'POST',
      body: JSON.stringify({ action }),
    });
    onRefreshMembers();
  };

  const renderGroup = (title: string, list: CommunityMember[], dimmed = false) => {
    if (list.length === 0) return null;
    return (
      <div className="space-y-1">
        <div className="px-2 text-[10px] font-semibold tracking-wider text-slate-400">
          {title} · {list.length}
        </div>
        {list.map((m) => (
          <div
            key={m.userId}
            className={`group flex items-center justify-between gap-2 px-2 py-1.5 rounded-xl hover:bg-white/[0.05] transition-colors ${
              dimmed ? 'opacity-60' : ''
            }`}
          >
            <button
              type="button"
              onClick={() => onSelectUser(m.userId)}
              className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
            >
              <div className="relative shrink-0">
                <img
                  src={m.avatarUrl || '/src/assets/images/avatar_voyager.jpg'}
                  alt={m.displayName}
                  referrerPolicy="no-referrer"
                  className="w-8 h-8 rounded-full object-cover"
                />
                <span
                  className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-[#070c1a] ${
                    PRESENCE_DOT[m.presence] || PRESENCE_DOT.offline
                  }`}
                />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-medium text-slate-100 truncate" style={{ color: m.roleColor !== '#94a3b8' ? m.roleColor : undefined }}>
                    {m.displayName}
                  </span>
                  {m.isBot && (
                    <span className="px-1.5 py-0.5 rounded bg-indigo-500/20 text-[9px] font-mono text-indigo-300">
                      AI
                    </span>
                  )}
                </div>
                {m.activity && (
                  <div className="text-[10px] text-slate-400 truncate">{m.activity}</div>
                )}
              </div>
            </button>

            {canManage && m.userId !== community.owner_id && m.userId !== currentUser.id && (
              <div className="hidden group-hover:flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  title={m.isModerator ? 'Remove Moderator' : 'Make Moderator'}
                  onClick={() => handleMemberAction(m.userId, 'toggle_mod')}
                  className="p-1 rounded-md hover:bg-white/10 text-indigo-300 cursor-pointer"
                >
                  <Shield className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  title="Remove from Community"
                  onClick={() => handleMemberAction(m.userId, 'kick')}
                  className="p-1 rounded-md hover:bg-rose-500/20 text-rose-300 cursor-pointer"
                >
                  <UserMinus className="w-3 h-3" />
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
    );
  };

  return (
    <aside className="w-full md:w-[240px] shrink-0 border-l border-white/[0.08] bg-[#070c1a]/60 backdrop-blur-xl p-3 overflow-y-auto space-y-4">
      <div className="px-2 text-xs font-semibold text-slate-300">
        Members · <span className="tabular-nums">{members.length}</span>
      </div>
      {renderGroup('ONLINE', online)}
      {renderGroup('IDLE', idle)}
      {renderGroup('OFFLINE', offline, true)}
    </aside>
  );
};
