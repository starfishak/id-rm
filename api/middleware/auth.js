export const authenticate = async (request, reply) => {
  try {
    await request.jwtVerify();
  } catch (error) {
    reply.code(401).send({
      error: 'Unauthorized',
      message: 'Invalid or missing token'
    });
  }
};

export const requireRole = (...roles) => {
  return async (request, reply) => {
    await authenticate(request, reply);
    
    if (!roles.includes(request.user.role)) {
      reply.code(403).send({
        error: 'Forbidden',
        message: 'Insufficient permissions'
      });
    }
  };
};