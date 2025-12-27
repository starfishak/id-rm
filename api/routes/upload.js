import { authenticate } from '../middleware/auth.js';
import { config } from '../utils/config.js';
import { writeFile, mkdir } from 'fs/promises';
import { join, extname } from 'path';
import { existsSync } from 'fs';

export default async function uploadRoutes(fastify, options) {
  // Upload file
  fastify.post('/', {
    preHandler: [authenticate]
  }, async (request, reply) => {
    try {
      const data = await request.file();
      
      if (!data) {
        return reply.code(400).send({
          error: 'Bad Request',
          message: 'No file uploaded'
        });
      }

      const { filename, mimetype } = data;
      const buffer = await data.toBuffer();

      // Validate file type
      const allowedTypes = [
        'image/jpeg',
        'image/png',
        'image/gif',
        'application/pdf',
        'text/csv',
        'application/vnd.ms-excel',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      ];

      if (!allowedTypes.includes(mimetype)) {
        return reply.code(400).send({
          error: 'Bad Request',
          message: 'File type not allowed'
        });
      }

      // Generate unique filename
      const timestamp = Date.now();
      const ext = extname(filename);
      const uniqueFilename = `${timestamp}-${Math.random().toString(36).substring(2)}${ext}`;

      // Ensure upload directory exists
      const uploadPath = join(process.cwd(), config.uploadDir);
      if (!existsSync(uploadPath)) {
        await mkdir(uploadPath, { recursive: true });
      }

      // Save file
      const filePath = join(uploadPath, uniqueFilename);
      await writeFile(filePath, buffer);

      const fileUrl = `/uploads/${uniqueFilename}`;

      return {
        filename: uniqueFilename,
        originalName: filename,
        mimetype,
        size: buffer.length,
        url: fileUrl
      };
    } catch (error) {
      fastify.log.error(error);
      return reply.code(500).send({
        error: 'Internal Server Error',
        message: 'Failed to upload file'
      });
    }
  });

  // Note: File serving is handled by @fastify/static plugin registered in server.js
  // Files are accessible at /uploads/:filename
}