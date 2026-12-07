import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { useAuth } from './AuthContext';
import toast from 'react-hot-toast';

const SocketContext = createContext(null);

export const SocketProvider = ({ children }) => {
  const { user } = useAuth();
  const socketRef = useRef(null);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (!user) return;

    const socket = io('http://localhost:5000', { withCredentials: true });
    socketRef.current = socket;

    socket.on('connect', () => {
      setConnected(true);
      // Join role-based room
      socket.emit('join', { pharmacyId: user.pharmacyId, role: user.role });
    });

    socket.on('disconnect', () => setConnected(false));

    // Real-time alert notifications
    socket.on('alert:new', (alert) => {
      const icon = alert.priority === 'CRITICAL' ? '🚨' : alert.priority === 'HIGH' ? '⚠️' : 'ℹ️';
      toast(`${icon} ${alert.title}`, {
        duration: 6000,
        style: {
          background: alert.priority === 'CRITICAL' ? '#fef2f2' : '#fffbeb',
          border: `1px solid ${alert.priority === 'CRITICAL' ? '#fca5a5' : '#fcd34d'}`,
        },
      });
    });

    socket.on('stock:out', ({ medicineName }) => {
      toast.error(`⛔ ${medicineName} is now OUT OF STOCK`, { duration: 8000 });
    });

    socket.on('stock:low', ({ medicineName, currentStock }) => {
      toast(`⚠️ ${medicineName} is running low (${currentStock} remaining)`, {
        duration: 5000,
        style: { background: '#fffbeb', border: '1px solid #fcd34d' },
      });
    });

    socket.on('transfer:request', () => {
      toast('📦 New transfer request received', { duration: 5000 });
    });

    socket.on('transfer:approved', () => {
      toast.success('✅ Your transfer request was approved', { duration: 5000 });
    });

    socket.on('transfer:rejected', () => {
      toast.error('❌ Your transfer request was rejected', { duration: 5000 });
    });

    return () => { socket.disconnect(); };
  }, [user]);

  return (
    <SocketContext.Provider value={{ socket: socketRef.current, connected }}>
      {children}
    </SocketContext.Provider>
  );
};

export const useSocket = () => useContext(SocketContext);
