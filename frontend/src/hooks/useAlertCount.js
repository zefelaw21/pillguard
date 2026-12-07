import { useState, useEffect } from 'react';
import { alertsAPI } from '../api';
import { useSocket } from '../context/SocketContext';

const useAlertCount = () => {
  const [count, setCount] = useState(0);
  const { socket } = useSocket();

  const fetchCount = async () => {
    try {
      const { data } = await alertsAPI.unreadCount();
      setCount(data.data.count);
    } catch { /* silent */ }
  };

  useEffect(() => {
    fetchCount();
  }, []);

  // Increment count when new alert arrives via socket
  useEffect(() => {
    if (!socket) return;
    const handler = () => setCount((c) => c + 1);
    socket.on('alert:new', handler);
    return () => socket.off('alert:new', handler);
  }, [socket]);

  return { count, refetch: fetchCount, markAllRead: () => setCount(0) };
};

export default useAlertCount;
