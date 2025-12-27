import { authenticate, requireRole } from '../middleware/auth.js';

export default async function raceRoutes(fastify, options) {
  // Get all races
  fastify.get('/', async (request, reply) => {
    try {
      const races = await fastify.prisma.race.findMany({
        include: {
          _count: {
            select: {
              participants: true
            }
          }
        },
        orderBy: {
          createdAt: 'desc'
        }
      });

      return { races };
    } catch (error) {
      fastify.log.error(error);
      return reply.code(500).send({
        error: 'Internal Server Error',
        message: 'Failed to fetch races'
      });
    }
  });

  // Get race by ID
  fastify.get('/:id', async (request, reply) => {
    const { id } = request.params;

    try {
      const race = await fastify.prisma.race.findUnique({
        where: { id },
        include: {
          participants: {
            include: {
              user: {
                select: {
                  id: true,
                  firstName: true,
                  lastName: true,
                  email: true
                }
              },
              checkpointTimes: {
                include: {
                  checkpoint: true
                },
                orderBy: {
                  timestamp: 'desc'
                }
              }
            }
          },
          checkpoints: {
            include: {
              leg: true
            },
            orderBy: {
              checkpointNumber: 'asc'
            }
          },
          legs: {
            orderBy: {
              sequence: 'asc'
            }
          }
        }
      });

      if (!race) {
        return reply.code(404).send({
          error: 'Not Found',
          message: 'Race not found'
        });
      }

      return { race };
    } catch (error) {
      fastify.log.error(error);
      return reply.code(500).send({
        error: 'Internal Server Error',
        message: 'Failed to fetch race'
      });
    }
  });

  // Create new race (admin only)
  fastify.post('/', {
    preHandler: [requireRole('ADMIN')]
  }, async (request, reply) => {
    const { name, description, startTime, endTime } = request.body;

    try {
      const race = await fastify.prisma.race.create({
        data: {
          name,
          description,
          startTime: new Date(startTime),
          endTime: endTime ? new Date(endTime) : null
        }
      });

      return { race };
    } catch (error) {
      fastify.log.error(error);
      return reply.code(500).send({
        error: 'Internal Server Error',
        message: 'Failed to create race'
      });
    }
  });

  // Register for race
  fastify.post('/:id/register', {
    preHandler: [authenticate]
  }, async (request, reply) => {
    const { id: raceId } = request.params;
    const { teamNumber } = request.body;
    const userId = request.user.id;

    try {
      // Check if race exists
      const race = await fastify.prisma.race.findUnique({
        where: { id: raceId }
      });

      if (!race) {
        return reply.code(404).send({
          error: 'Not Found',
          message: 'Race not found'
        });
      }

      // Check if user is already registered
      const existingParticipant = await fastify.prisma.participant.findUnique({
        where: {
          raceId_userId: {
            raceId,
            userId
          }
        }
      });

      if (existingParticipant) {
        return reply.code(409).send({
          error: 'Conflict',
          message: 'Already registered for this race'
        });
      }

      // Create participant
      const participant = await fastify.prisma.participant.create({
        data: {
          raceId,
          userId,
          teamNumber
        },
        include: {
          user: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true
            }
          },
          race: {
            select: {
              id: true,
              name: true
            }
          }
        }
      });

      return { participant };
    } catch (error) {
      fastify.log.error(error);
      return reply.code(500).send({
        error: 'Internal Server Error',
        message: 'Failed to register for race'
      });
    }
  });

  // Check in to checkpoint
  fastify.post('/:id/checkin', {
    preHandler: [authenticate]
  }, async (request, reply) => {
    const { id: raceId } = request.params;
    const { checkpointId, actionType = 'CHECK_IN', note } = request.body;
    const userId = request.user.id;

    try {
      // Find participant
      const participant = await fastify.prisma.participant.findUnique({
        where: {
          raceId_userId: {
            raceId,
            userId
          }
        }
      });

      if (!participant) {
        return reply.code(404).send({
          error: 'Not Found',
          message: 'Not registered for this race'
        });
      }

      // Create checkpoint time
      const checkpointTime = await fastify.prisma.checkpointTime.create({
        data: {
          participantId: participant.id,
          checkpointId,
          actionType,
          timestamp: new Date(),
          note
        },
        include: {
          checkpoint: true,
          participant: {
            include: {
              user: {
                select: {
                  firstName: true,
                  lastName: true
                }
              }
            }
          }
        }
      });

      return { checkpointTime };
    } catch (error) {
      fastify.log.error(error);
      return reply.code(500).send({
        error: 'Internal Server Error',
        message: 'Failed to record checkpoint time'
      });
    }
  });

  // Get race results
  fastify.get('/:id/results', async (request, reply) => {
    const { id: raceId } = request.params;

    try {
      const results = await fastify.prisma.participant.findMany({
        where: { raceId },
        include: {
          user: {
            select: {
              firstName: true,
              lastName: true
            }
          },
          checkpointTimes: {
            include: {
              checkpoint: true
            },
            orderBy: {
              timestamp: 'asc'
            }
          }
        },
        orderBy: [
          { scratched: 'asc' },
          { timeOut: 'asc' }
        ]
      });

      return { results };
    } catch (error) {
      fastify.log.error(error);
      return reply.code(500).send({
        error: 'Internal Server Error',
        message: 'Failed to fetch race results'
      });
    }
  });
}