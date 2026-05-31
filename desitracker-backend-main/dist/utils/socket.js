"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getSocketIO = exports.initSocket = void 0;
const socket_io_1 = require("socket.io");
const jwt_1 = require("./jwt");
const config_1 = __importDefault(require("../config"));
let io;
const initSocket = (server) => {
    io = new socket_io_1.Server(server, {
        cors: {
            origin: '*', // Adjust for production
            methods: ['GET', 'POST', 'PUT', 'DELETE'],
        },
    });
    io.use((socket, next) => {
        var _a;
        try {
            const token = socket.handshake.auth.token || ((_a = socket.handshake.headers.authorization) === null || _a === void 0 ? void 0 : _a.split(' ')[1]);
            if (!token) {
                return next(new Error('Authentication error: No token provided'));
            }
            const decoded = jwt_1.JwtHelpers.verifyToken(token, config_1.default.jwt.accessSecret);
            // We attach the user ID and role, but we also expect the client to tell us which business room to join
            // since a user might be a staff member for a specific business.
            socket.user = decoded;
            next();
        }
        catch (err) {
            return next(new Error('Authentication error: Invalid token'));
        }
    });
    io.on('connection', (socket) => {
        console.log(`Socket connected: ${socket.id}`);
        // Client explicitly requests to join a business room
        socket.on('join_business', (businessId) => {
            socket.join(`business_${businessId}`);
            console.log(`Socket ${socket.id} joined room business_${businessId}`);
        });
        socket.on('leave_business', (businessId) => {
            socket.leave(`business_${businessId}`);
            console.log(`Socket ${socket.id} left room business_${businessId}`);
        });
        socket.on('disconnect', () => {
            console.log(`Socket disconnected: ${socket.id}`);
        });
    });
    return io;
};
exports.initSocket = initSocket;
const getSocketIO = () => {
    if (!io) {
        throw new Error('Socket.io not initialized!');
    }
    return io;
};
exports.getSocketIO = getSocketIO;
