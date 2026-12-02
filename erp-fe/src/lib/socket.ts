import { io, Socket } from 'socket.io-client';


let socket: Socket | null = null;

export const initializeSocket = (token: string) => {
    if (!token) return null;

    if (socket) {
        socket.auth = { token: `Bearer ${token}` };
        if (!socket.connected) {
            socket.connect();
        }
        return socket;
    }

    const apiUrl = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
    const baseUrl = apiUrl.replace(/\/api\/?$/, '');

    socket = io(baseUrl, {
        auth: { token: `Bearer ${token}` },
        transports: ['websocket', 'polling'],
        reconnection: true,
        reconnectionAttempts: 10,
        reconnectionDelay: 1000,
        reconnectionDelayMax: 10000,
        timeout: 20000,
    });

    socket.on('connect_error', (err) => {
        if (err.message?.toLowerCase().includes('authentication')) {
            socket?.disconnect();
        }
    });

    return socket;
};

export const getSocket = () => socket;

export const disconnectSocket = () => {
    if (socket) {
        socket.removeAllListeners();
        socket.disconnect();
        socket = null;
    }
};
