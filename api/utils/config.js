import dotenv from 'dotenv';

// Load environment variables
dotenv.config();

import { join } from 'path';

export const config = {
  port: parseInt(process.env.PORT) || 3000,
  nodeEnv: process.env.NODE_ENV || 'development',
  databaseUrl: process.env.DATABASE_URL,
  jwtSecret: process.env.JWT_SECRET || 'fallback-secret-key',
  uploadDir: join(process.cwd(), process.env.UPLOAD_DIR || 'uploads'),
  maxFileSize: parseInt(process.env.MAX_FILE_SIZE) || 10485760, // 10MB
  
  // DigitalOcean Spaces (for production)
  doSpaces: {
    endpoint: process.env.DO_SPACES_ENDPOINT,
    key: process.env.DO_SPACES_KEY,
    secret: process.env.DO_SPACES_SECRET,
    bucket: process.env.DO_SPACES_BUCKET
  }
};