import { hashPassword, verifyPassword, generateJWTPayload } from '../utils/auth.js';

export default async function authRoutes(fastify, options) {
  // User registration
  fastify.post('/register', async (request, reply) => {
    const { email, password, firstName, lastName, phone, role = 'RACER' } = request.body;

    try {
      // Check if user already exists
      const existingUser = await fastify.prisma.user.findUnique({
        where: { email }
      });

      if (existingUser) {
        return reply.code(409).send({
          error: 'Conflict',
          message: 'User with this email already exists'
        });
      }

      // Hash password
      const hashedPassword = await hashPassword(password);

      // Create user
      const user = await fastify.prisma.user.create({
        data: {
          email,
          password: hashedPassword,
          firstName,
          lastName,
          phone,
          role
        },
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
          role: true,
          createdAt: true
        }
      });

      // Generate JWT
      const token = fastify.jwt.sign(generateJWTPayload(user));

      return {
        user,
        token
      };
    } catch (error) {
      fastify.log.error(error);
      return reply.code(500).send({
        error: 'Internal Server Error',
        message: 'Failed to create user'
      });
    }
  });

  // User login
  fastify.post('/login', async (request, reply) => {
    const { email, password } = request.body;

    try {
      // Find user
      const user = await fastify.prisma.user.findUnique({
        where: { email }
      });

      if (!user) {
        return reply.code(401).send({
          error: 'Unauthorized',
          message: 'Invalid credentials'
        });
      }

      // Verify password
      const isValidPassword = await verifyPassword(password, user.password);

      if (!isValidPassword) {
        return reply.code(401).send({
          error: 'Unauthorized',
          message: 'Invalid credentials'
        });
      }

      // Generate JWT
      const token = fastify.jwt.sign(generateJWTPayload(user));

      return {
        user: {
          id: user.id,
          email: user.email,
          firstName: user.firstName,
          lastName: user.lastName,
          role: user.role,
          createdAt: user.createdAt
        },
        token
      };
    } catch (error) {
      fastify.log.error(error);
      return reply.code(500).send({
        error: 'Internal Server Error',
        message: 'Login failed'
      });
    }
  });

  // Get current user profile
  fastify.get('/profile', {
    preHandler: [fastify.authenticate]
  }, async (request, reply) => {
    try {
      const user = await fastify.prisma.user.findUnique({
        where: { id: request.user.id },
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
          phone: true,
          role: true,
          createdAt: true,
          updatedAt: true
        }
      });

      if (!user) {
        return reply.code(404).send({
          error: 'Not Found',
          message: 'User not found'
        });
      }

      return { user };
    } catch (error) {
      fastify.log.error(error);
      return reply.code(500).send({
        error: 'Internal Server Error',
        message: 'Failed to get user profile'
      });
    }
  });
}