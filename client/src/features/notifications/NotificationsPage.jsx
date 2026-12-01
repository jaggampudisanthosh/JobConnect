import { Bell, CheckCheck, ExternalLink, Mail, Radio } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  CardContent,
  EmptyState,
  LoadingSkeleton,
  PageHeader,
} from '../../components/ui/index.js';
import { notificationsApi } from '../../services/apiClient.js';
import { useRealtimeNotifications } from './useRealtimeNotifications.js';

export function NotificationsPage({ badge = 'Live Feed', settingsPath = '' }) {
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState(null);
  const [busyId, setBusyId] = useState('');
  const [markingAll, setMarkingAll] = useState(false);

  const loadNotifications = useCallback((onlyUnread) => {
    notificationsApi
      .list({ unreadOnly: onlyUnread ? 'true' : '' })
      .then((res) => {
        setNotifications(res.notifications || []);
        setUnreadCount(res.unreadCount || 0);
      })
      .catch((err) => setNotice({ variant: 'error', title: 'Load failed', text: err.message }))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    let active = true;
    notificationsApi
      .list({ unreadOnly: unreadOnly ? 'true' : '' })
      .then((res) => {
        if (!active) return;
        setNotifications(res.notifications || []);
        setUnreadCount(res.unreadCount || 0);
      })
      .catch((err) => {
        if (active) setNotice({ variant: 'error', title: 'Load failed', text: err.message });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [unreadOnly]);

  const handleRealtimeEvent = useCallback(
    (kind, payload) => {
      if (kind === 'new' && payload?.notification) {
        setNotifications((prev) => {
          const exists = prev.some((n) => n.id === payload.notification.id);
          return exists ? prev : [payload.notification, ...prev];
        });
        setUnreadCount(payload.unreadCount ?? 0);
      } else if (kind === 'read' && payload?.notificationId) {
        setNotifications((prev) =>
          prev.map((n) =>
            n.id === payload.notificationId ? { ...n, isRead: true } : n,
          ),
        );
        setUnreadCount(payload.unreadCount ?? 0);
      } else if (kind === 'read_all') {
        setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
        setUnreadCount(0);
      }
    },
    [],
  );

  const { socketConnected } = useRealtimeNotifications({
    enabled: true,
    onEvent: handleRealtimeEvent,
  });

  const handleMarkRead = async (id) => {
    setBusyId(id);
    try {
      const res = await notificationsApi.markRead(id);
      setNotifications((prev) =>
        prev
          .map((n) => (n.id === id ? res.notification : n))
          .filter((n) => (unreadOnly ? !n.isRead : true)),
      );
      setUnreadCount(res.unreadCount ?? 0);
    } catch (err) {
      setNotice({ variant: 'error', title: 'Update failed', text: err.message });
    } finally {
      setBusyId('');
    }
  };

  const handleMarkAllRead = async () => {
    setMarkingAll(true);
    try {
      await notificationsApi.markAllRead();
      setNotifications((prev) =>
        unreadOnly ? [] : prev.map((n) => ({ ...n, isRead: true })),
      );
      setUnreadCount(0);
    } catch (err) {
      setNotice({ variant: 'error', title: 'Update failed', text: err.message });
    } finally {
      setMarkingAll(false);
    }
  };

  if (loading) return <LoadingSkeleton rows={4} />;

  return (
    <>
      <PageHeader
        badge={badge}
        title={`Notifications (${unreadCount} unread)`}
        description="Real-time interview alerts, saved-search updates, application status changes, and moderation decisions."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={socketConnected ? 'success' : 'neutral'}>
              <Radio className="mr-1 h-3 w-3" aria-hidden="true" />
              {socketConnected ? 'Live Connected' : 'Synced via API'}
            </Badge>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setLoading(true);
                setUnreadOnly((v) => !v);
              }}
            >
              {unreadOnly ? 'Show All' : 'Unread Only'}
            </Button>
            {unreadCount > 0 && (
              <Button size="sm" loading={markingAll} onClick={handleMarkAllRead}>
                <CheckCheck className="h-4 w-4" aria-hidden="true" />
                Mark All Read
              </Button>
            )}
            {settingsPath && (
              <Button to={settingsPath} size="sm" variant="outline">
                Preferences
              </Button>
            )}
          </div>
        }
      />

      {notice && (
        <AlertBanner variant={notice.variant} title={notice.title}>
          {notice.text}
        </AlertBanner>
      )}

      {notifications.length === 0 ? (
        <EmptyState
          icon={Bell}
          statusBadge={null}
          title={unreadOnly ? 'No unread notifications' : 'No notifications yet'}
          description="Real notifications will appear here in real time as applications, interviews, approvals, and saved search alerts occur."
          actions={
            unreadOnly ? (
              <Button
                variant="outline"
                onClick={() => {
                  setLoading(true);
                  setUnreadOnly(false);
                  loadNotifications(false);
                }}
              >
                View All History
              </Button>
            ) : null
          }
        />
      ) : (
        <div className="space-y-3">
          {notifications.map((item) => (
            <Card
              key={item.id}
              className={item.isRead ? 'opacity-85' : 'border-primary/30 bg-primary/[0.02]'}
            >
              <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    {!item.isRead && <Badge variant="primary">Unread</Badge>}
                    <Badge variant="neutral">{item.type.replace(/_/g, ' ')}</Badge>
                    {item.channels?.email && (
                      <span className="inline-flex items-center gap-1 text-xs text-dark/60">
                        <Mail className="h-3 w-3" aria-hidden="true" />
                        Email dispatched
                      </span>
                    )}
                    <span className="text-xs text-dark/55">
                      {new Date(item.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <h2 className="font-display text-base font-bold text-dark">{item.title}</h2>
                  <p className="text-sm text-dark/75">{item.message}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {item.actionUrl && (
                    <Link
                      to={item.actionUrl}
                      className="inline-flex items-center gap-1 rounded-xl border border-dark/15 px-3 py-1.5 text-xs font-semibold text-dark transition hover:border-primary/40 hover:text-primary"
                    >
                      Open
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </Link>
                  )}
                  {!item.isRead && (
                    <Button
                      size="sm"
                      variant="outline"
                      loading={busyId === item.id}
                      onClick={() => handleMarkRead(item.id)}
                    >
                      Mark Read
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
