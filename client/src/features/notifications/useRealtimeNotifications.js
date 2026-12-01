import { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { getSocketOrigin, notificationsApi } from '../../services/apiClient.js';

export function useRealtimeNotifications({ enabled = true, onEvent } = {}) {
  const [unreadCount, setUnreadCount] = useState(0);
  const [socketConnected, setSocketConnected] = useState(false);
  const onEventRef = useRef(onEvent);

  useEffect(() => {
    onEventRef.current = onEvent;
  }, [onEvent]);

  useEffect(() => {
    if (!enabled) return undefined;
    let active = true;

    notificationsApi
      .getUnreadCount()
      .then((res) => {
        if (active && typeof res?.unreadCount === 'number') {
          setUnreadCount(res.unreadCount);
        }
      })
      .catch(() => {});

    const socket = io(getSocketOrigin(), {
      withCredentials: true,
      transports: ['websocket', 'polling'],
    });

    socket.on('connect', () => {
      if (active) setSocketConnected(true);
    });

    socket.on('disconnect', () => {
      if (active) setSocketConnected(false);
    });

    socket.on('notification:new', (payload) => {
      if (!active) return;
      if (typeof payload?.unreadCount === 'number') {
        setUnreadCount(payload.unreadCount);
      }
      onEventRef.current?.('new', payload);
    });

    socket.on('notification:read', (payload) => {
      if (!active) return;
      if (typeof payload?.unreadCount === 'number') {
        setUnreadCount(payload.unreadCount);
      }
      onEventRef.current?.('read', payload);
    });

    socket.on('notification:read_all', (payload) => {
      if (!active) return;
      setUnreadCount(typeof payload?.unreadCount === 'number' ? payload.unreadCount : 0);
      onEventRef.current?.('read_all', payload);
    });

    return () => {
      active = false;
      socket.disconnect();
    };
  }, [enabled]);

  return { unreadCount, setUnreadCount, socketConnected };
}
