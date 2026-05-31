import { Server as SocketIOServer } from 'socket.io';
import { Server as HttpServer } from 'http';
import { JwtHelpers } from './jwt';
import config from '../config';
import { JwtPayload } from 'jsonwebtoken';

let io: SocketIOServer;

export const initSocket = (server: HttpServer) => {
  io = new SocketIOServer(server, {
    cors: {
      origin: '*', // Adjust for production
      methods: ['GET', 'POST', 'PUT', 'DELETE'],
    },
  });

  io.use((socket, next) => {
    try {
      const token = socket.handshake.auth.token || socket.handshake.headers.authorization?.split(' ')[1];
      if (!token) {
        return next(new Error('Authentication error: No token provided'));
      }
      
      const decoded = JwtHelpers.verifyToken(token, config.jwt.accessSecret as string) as JwtPayload;
      // We attach the user ID and role, but we also expect the client to tell us which business room to join
      // since a user might be a staff member for a specific business.
      (socket as any).user = decoded;
      next();
    } catch (err) {
      return next(new Error('Authentication error: Invalid token'));
    }
  });

  io.on('connection', (socket) => {
    console.log(`Socket connected: ${socket.id}`);

    // Client explicitly requests to join a business room
    socket.on('join_business', (businessId: string) => {
      socket.join(`business_${businessId}`);
      console.log(`Socket ${socket.id} joined room business_${businessId}`);
    });

    socket.on('leave_business', (businessId: string) => {
      socket.leave(`business_${businessId}`);
      console.log(`Socket ${socket.id} left room business_${businessId}`);
    });

    socket.on('disconnect', () => {
      console.log(`Socket disconnected: ${socket.id}`);
    });
  });

  return io;
};

export const getSocketIO = () => {
  if (!io) {
    throw new Error('Socket.io not initialized!');
  }
  return io;
};
