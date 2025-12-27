import Fastify from 'fastify';
import { PrismaClient } from '@prisma/client';
import cors from '@fastify/cors';
import jwt from '@fastify/jwt';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import { config } from './utils/config.js';

// Routes
import authRoutes from './routes/auth.js';
import raceRoutes from './routes/races.js';
import uploadRoutes from './routes/upload.js';

// Middleware
import { authenticate } from './middleware/auth.js';

const fastify = Fastify({
  logger: process.env.NODE_ENV === 'development' ? {
    level: 'info',
    transport: {
      target: 'pino-pretty',
      options: {
        colorize: true
      }
    }
  } : {
    level: 'info'
  }
});

// Database connection
const prisma = new PrismaClient();
fastify.decorate('prisma', prisma);

// Register plugins
await fastify.register(cors, {
  origin: true,
  credentials: true
});

await fastify.register(jwt, {
  secret: config.jwtSecret
});

await fastify.register(multipart, {
  limits: {
    fileSize: config.maxFileSize
  }
});

await fastify.register(fastifyStatic, {
  root: config.uploadDir,
  prefix: '/uploads/'
});

// Register auth middleware
fastify.decorate('authenticate', authenticate);

// Health check
fastify.get('/health', async (request, reply) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return { status: 'ok', timestamp: new Date().toISOString() };
  } catch (error) {
    reply.code(500);
    return { status: 'error', message: 'Database connection failed' };
  }
});

// Register routes
await fastify.register(authRoutes, { prefix: '/auth' });
await fastify.register(raceRoutes, { prefix: '/races' });
await fastify.register(uploadRoutes, { prefix: '/upload' });

// Error handling
fastify.setErrorHandler((error, request, reply) => {
  fastify.log.error(error);
  
  if (error.validation) {
    reply.code(400).send({
      error: 'Validation Error',
      message: error.message,
      details: error.validation
    });
    return;
  }

  if (error.statusCode) {
    reply.code(error.statusCode).send({
      error: error.name,
      message: error.message
    });
    return;
  }

  reply.code(500).send({
    error: 'Internal Server Error',
    message: 'Something went wrong'
  });
});

// Graceful shutdown
const gracefulShutdown = async (signal) => {
  fastify.log.info(`Received ${signal}, shutting down gracefully`);
  
  try {
    await prisma.$disconnect();
    await fastify.close();
    process.exit(0);
  } catch (error) {
    fastify.log.error('Error during shutdown:', error);
    process.exit(1);
  }
};

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

// Start server
const start = async () => {
  try {
    const port = config.port;
    const host = '0.0.0.0';
    
    await fastify.listen({ port, host });
    fastify.log.info(`Server listening on http://${host}:${port}`);
  } catch (error) {
    fastify.log.error(error);
    process.exit(1);
  }
};

start();