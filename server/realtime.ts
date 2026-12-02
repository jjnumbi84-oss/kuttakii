import { WebSocketServer, WebSocket } from 'ws';
import type { Server } from 'http';
import { getSessionFromToken, getSessionFromCookieHeader, isSameOriginRequest, type AuthUser } from './auth.ts';
import { db } from './db.ts';

interface ClientConn {
  ws: WebSocket;
  user: AuthUser;
  subscriptions: Set<string>;
}

export class RealtimeHub {
  private wss: WebSocketServer;
  private clients = new Map<WebSocket, ClientConn>();
  private messageTimestamps: number[] = [];

  constructor(httpServer: Server) {
    this.wss = new WebSocketServer({ server: httpServer, path: '/ws' });
    this.setup();
  }

  private setup() {
    this.wss.on('connection', (ws, req) => {
      let authed = false;

      const registerConn = (user: AuthUser) => {
        authed = true;
        clearTimeout(authTimer);
        const conn: ClientConn = {
          ws,
          user,
          subscriptions: new Set([`user:${user.id}`]),
        };
        if (user.role === 'admin') {
          conn.subscriptions.add('admin');
        }
        this.clients.set(ws, conn);
        this.sendToClient(ws, { type: 'auth:ok', userId: user.id });
        this.broadcastPresence(user.id);
        this.pushAdminMetrics();
      };

      const authTimer = setTimeout(() => {
        if (!authed) ws.close(4001, 'Auth timeout');
      }, 10_000);

      // Auto-authenticate from HttpOnly session cookie when same-origin
      if (isSameOriginRequest(req as any)) {
        const cookieUser = getSessionFromCookieHeader(String(req.headers.cookie || ''));
        if (cookieUser) {
          registerConn(cookieUser);
        }
      }

      ws.on('message', (raw) => {
        try {
          const msg = JSON.parse(raw.toString());
          if (msg.type === 'auth') {
            if (authed) return;
            const user = getSessionFromToken(String(msg.token || ''));
            if (!user) {
              ws.close(4003, 'Invalid session');
              return;
            }
            registerConn(user);
            return;
          }

          const conn = this.clients.get(ws);
          if (!conn) return;

          // Refresh session validity
          const latestUser = db
            .prepare(`SELECT role, status, presence FROM users WHERE id = ?`)
            .get(conn.user.id) as any;
          if (!latestUser || latestUser.status !== 'active') {
            ws.close(4003, 'Account inactive');
            return;
          }
          conn.user.role = latestUser.role;
          conn.user.presence = latestUser.presence;

          switch (msg.type) {
            case 'subscribe': {
              const scope = String(msg.scope || '');
              if (this.canSubscribe(conn.user, scope)) {
                conn.subscriptions.add(scope);
              }
              break;
            }
            case 'unsubscribe': {
              conn.subscriptions.delete(String(msg.scope || ''));
              break;
            }
            case 'typing': {
              const scope = String(msg.scope || '');
              if (this.canSubscribe(conn.user, scope)) {
                this.broadcastToScope(
                  scope,
                  {
                    type: 'typing',
                    scope,
                    userId: conn.user.id,
                    username: conn.user.username,
                    isTyping: Boolean(msg.isTyping),
                  },
                  conn.user.id
                );
              }
              break;
            }
            case 'webrtc:signal': {
              const targetUserId = String(msg.targetUserId || '');
              if (targetUserId) {
                this.sendToUser(targetUserId, {
                  type: 'webrtc:signal',
                  fromUserId: conn.user.id,
                  callId: msg.callId,
                  signal: msg.signal,
                });
              }
              break;
            }
            case 'call:media-state': {
              const callId = String(msg.callId || '');
              if (callId) {
                db.prepare(
                  `UPDATE call_participants SET muted = ?, video_on = ?, screen_sharing = ? WHERE call_id = ? AND user_id = ?`
                ).run(msg.muted ? 1 : 0, msg.videoOn ? 1 : 0, msg.screenSharing ? 1 : 0, callId, conn.user.id);
                this.broadcastToScope(`call:${callId}`, {
                  type: 'call:media-state',
                  callId,
                  userId: conn.user.id,
                  muted: Boolean(msg.muted),
                  videoOn: Boolean(msg.videoOn),
                  screenSharing: Boolean(msg.screenSharing),
                });
              }
              break;
            }
          }
        } catch {
          // Ignore malformed JSON frames
        }
      });

      ws.on('close', () => {
        clearTimeout(authTimer);
        const conn = this.clients.get(ws);
        if (conn) {
          this.clients.delete(ws);
          this.broadcastPresence(conn.user.id);
          this.pushAdminMetrics();
        }
      });
    });
  }

  private canSubscribe(user: AuthUser, scope: string): boolean {
    if (scope === 'admin') return user.role === 'admin';
    if (scope.startsWith('channel:')) {
      const channelId = scope.slice('channel:'.length);
      const ch = db.prepare(`SELECT community_id FROM channels WHERE id = ?`).get(channelId) as any;
      if (!ch) return false;
      const member = db
        .prepare(`SELECT 1 FROM community_members WHERE community_id = ? AND user_id = ?`)
        .get(ch.community_id, user.id);
      return Boolean(member || user.role === 'admin');
    }
    if (scope.startsWith('community:')) {
      const commId = scope.slice('community:'.length);
      const member = db
        .prepare(`SELECT 1 FROM community_members WHERE community_id = ? AND user_id = ?`)
        .get(commId, user.id);
      return Boolean(member || user.role === 'admin');
    }
    if (scope.startsWith('dm:')) {
      const dmId = scope.slice('dm:'.length);
      const dm = db.prepare(`SELECT user1_id, user2_id FROM direct_messages WHERE id = ?`).get(dmId) as any;
      return Boolean(dm && (dm.user1_id === user.id || dm.user2_id === user.id));
    }
    if (scope.startsWith('group:')) {
      const groupId = scope.slice('group:'.length);
      const gm = db.prepare(`SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?`).get(groupId, user.id);
      return Boolean(gm);
    }
    if (scope.startsWith('call:')) {
      return true;
    }
    return false;
  }

  public isUserConnected(userId: string): boolean {
    for (const conn of this.clients.values()) {
      if (conn.user.id === userId) return true;
    }
    return false;
  }

  public getEffectivePresence(userId: string, forAdmin = false): string {
    const row = db.prepare(`SELECT presence, role, is_bot FROM users WHERE id = ?`).get(userId) as any;
    if (!row) return 'offline';
    if (row.is_bot) return 'online';
    if (row.presence === 'invisible') {
      return forAdmin ? 'invisible' : 'offline';
    }
    const connected = this.isUserConnected(userId);
    if (!connected) return 'offline';
    return row.presence;
  }

  public broadcastPresence(userId: string) {
    const publicPresence = this.getEffectivePresence(userId, false);
    const adminPresence = this.getEffectivePresence(userId, true);
    for (const conn of this.clients.values()) {
      this.sendToClient(conn.ws, {
        type: 'presence:update',
        userId,
        presence: conn.user.role === 'admin' ? adminPresence : publicPresence,
      });
    }
  }

  public recordMessageMetric() {
    const now = Date.now();
    this.messageTimestamps.push(now);
    this.messageTimestamps = this.messageTimestamps.filter((t) => now - t < 60_000);
    this.pushAdminMetrics();
  }

  public getMetrics() {
    const now = Date.now();
    this.messageTimestamps = this.messageTimestamps.filter((t) => now - t < 60_000);
    const connectedUserIds = new Set<string>();
    for (const c of this.clients.values()) {
      connectedUserIds.add(c.user.id);
    }
    const totalUsers = (db.prepare(`SELECT COUNT(*) as c FROM users WHERE is_bot = 0`).get() as any).c;
    const communities = (db.prepare(`SELECT COUNT(*) as c FROM communities`).get() as any).c;
    const activeCalls = (db.prepare(`SELECT COUNT(*) as c FROM calls WHERE status = 'active'`).get() as any).c;
    const storiesActive = (db.prepare(`SELECT COUNT(*) as c FROM stories WHERE expires_at > ?`).get(now) as any).c;
    const reportsOpen = (db.prepare(`SELECT COUNT(*) as c FROM reports WHERE status IN ('OPEN', 'REVIEWING')`).get() as any).c;

    return {
      usersOnline: connectedUserIds.size,
      totalUsers,
      communities,
      activeCalls,
      messagesPerMin: this.messageTimestamps.length,
      storiesActive,
      reportsOpen,
    };
  }

  public pushAdminMetrics() {
    const metrics = this.getMetrics();
    for (const conn of this.clients.values()) {
      if (conn.user.role === 'admin') {
        this.sendToClient(conn.ws, { type: 'admin:metrics', metrics });
      }
    }
  }

  public broadcastAll(payload: unknown) {
    for (const conn of this.clients.values()) {
      this.sendToClient(conn.ws, payload);
    }
  }

  public broadcastToScope(scope: string, payload: unknown, excludeUserId?: string) {
    for (const conn of this.clients.values()) {
      if (excludeUserId && conn.user.id === excludeUserId) continue;
      if (conn.subscriptions.has(scope)) {
        this.sendToClient(conn.ws, payload);
      }
    }
  }

  public sendToUser(userId: string, payload: unknown) {
    for (const conn of this.clients.values()) {
      if (conn.user.id === userId) {
        this.sendToClient(conn.ws, payload);
      }
    }
  }

  public disconnectSessions(sessionIds: string[]) {
    const set = new Set(sessionIds);
    for (const [ws, conn] of this.clients.entries()) {
      if (set.has(conn.user.sessionId)) {
        this.sendToClient(ws, { type: 'session:revoked' });
        ws.close(4003, 'Session revoked');
        this.clients.delete(ws);
      }
    }
    this.pushAdminMetrics();
  }

  private sendToClient(ws: WebSocket, payload: unknown) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }
}
