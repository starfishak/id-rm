# Iron Dog Race Management System - Modern Version

A modern, high-performance Node.js backend for the Iron Dog Race Management System, designed for deployment on DigitalOcean App Platform.

## Technology Stack

- **Backend:** Node.js + Fastify
- **Database:** PostgreSQL + Prisma ORM
- **Authentication:** JWT (stateless)
- **File Storage:** Local (dev) / DigitalOcean Spaces (prod)
- **Deployment:** Docker Compose (local) / DigitalOcean App Platform (prod)

## Quick Start

### Prerequisites

- **Node.js 18+** (with npm)
- **Docker Desktop** (includes Docker Compose)
- **Git**
- **At least 2GB free disk space** (for Docker images and database)
- **Available ports:** 3000 (API), 5432 (PostgreSQL)

### Local Development Setup

1. **Clone and navigate to the project:**
   ```bash
   cd modern/
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Set up environment variables:**
   ```bash
   cp .env.example .env
   # The default values work for local development
   ```

4. **Start services with Docker Compose:**
   ```bash
   npm run docker:up
   ```

5. **Generate Prisma client and run migrations:**
   ```bash
   npm run db:generate
   npm run db:migrate
   ```

6. **API will be available at:**
   - **API:** http://localhost:3000
   - **Health Check:** http://localhost:3000/health
   - **Database:** localhost:5432

### Alternative: Local Development without Docker

1. **Set up local PostgreSQL database**
2. **Update DATABASE_URL in .env**
3. **Run migrations:**
   ```bash
   npm run db:migrate
   ```
4. **Start development server:**
   ```bash
   npm run dev
   ```

## Project Structure

```
modern/
├── api/                    # Fastify application
│   ├── controllers/        # Business logic
│   ├── middleware/         # Auth and other middleware
│   ├── routes/            # API route definitions
│   ├── utils/             # Utility functions
│   └── server.js          # Main application entry point
├── prisma/                # Database schema and migrations
│   └── schema.prisma      # Prisma schema definition
├── uploads/               # Local file storage (dev only)
├── docker-compose.yml     # Local development services
├── .env                   # Environment variables
├── Dockerfile            # Container definition
└── package.json          # Dependencies and scripts
```

## API Endpoints

### Authentication
- `POST /auth/register` - User registration
- `POST /auth/login` - User login
- `GET /auth/profile` - Get current user profile

### Races
- `GET /races` - List all races
- `GET /races/:id` - Get race details
- `POST /races` - Create new race (admin only)
- `POST /races/:id/register` - Register for race
- `POST /races/:id/checkin` - Check in to checkpoint
- `GET /races/:id/results` - Get race results

### File Upload
- `POST /upload` - Upload file
- `GET /upload/:filename` - Serve uploaded file

### Health Check
- `GET /health` - API and database health status

## Database Schema

The modern system uses a simplified but extensible PostgreSQL schema:

- **Users:** Authentication and profile data
- **Races:** Race events and metadata
- **Participants:** User race registrations
- **Legs:** Race segments
- **Checkpoints:** Race checkpoint locations
- **CheckpointTimes:** Participant checkpoint actions

## Development Commands

```bash
# Development
npm run dev                 # Start development server with hot reload
npm run start              # Start production server

# Database
npm run db:generate        # Generate Prisma client
npm run db:migrate         # Run database migrations
npm run db:deploy          # Deploy migrations (production)
npm run db:studio          # Open Prisma Studio

# Docker
npm run docker:up          # Start all services
npm run docker:down        # Stop all services
```

## Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `DATABASE_URL` | PostgreSQL connection string | Required |
| `JWT_SECRET` | JWT signing secret | Required |
| `NODE_ENV` | Environment (development/production) | development |
| `PORT` | Server port | 3000 |
| `UPLOAD_DIR` | File upload directory | ./uploads |
| `MAX_FILE_SIZE` | Max upload size in bytes | 10485760 |

## Deployment to DigitalOcean

### Prerequisites
- DigitalOcean account
- GitHub repository

### Deployment Steps

1. **Set up DigitalOcean services:**
   - App Platform app
   - Managed PostgreSQL database
   - Spaces bucket (for file storage)

2. **Configure environment variables in App Platform:**
   ```
   DATABASE_URL=<managed-postgres-connection-string>
   JWT_SECRET=<secure-random-string>
   NODE_ENV=production
   DO_SPACES_ENDPOINT=<spaces-endpoint>
   DO_SPACES_KEY=<spaces-key>
   DO_SPACES_SECRET=<spaces-secret>
   DO_SPACES_BUCKET=<bucket-name>
   ```

3. **Deploy:**
   - Connect GitHub repository to App Platform
   - Configure build settings (Node.js, port 3000)
   - Enable auto-deploy on main branch push

## Security Features

- **JWT Authentication:** Stateless token-based auth
- **Password Hashing:** bcrypt with salt rounds
- **Role-based Access Control:** Admin/Racer permissions
- **File Upload Validation:** Type and size restrictions
- **HTTPS:** Enforced in production
- **CORS:** Configurable cross-origin requests

## Migration from Legacy System

The modern system maintains equivalent functionality to the legacy PHP system:

- **User Management:** Registration, authentication, profiles
- **Race Management:** Create races, manage participants
- **Checkpoint Tracking:** Real-time race progress
- **Results Calculation:** Race standings and times
- **File Handling:** Photo uploads and CSV exports

## Contributing

1. Follow the existing code style and patterns
2. Use TypeScript-style JSDoc comments
3. Include error handling in all routes
4. Test with both Docker and local development setups
5. Update documentation for any API changes

## Troubleshooting

### Common Issues

**Database connection fails:**
- Check if PostgreSQL is running
- Verify DATABASE_URL is correct
- Ensure database exists

**File uploads fail:**
- Check upload directory permissions
- Verify MAX_FILE_SIZE setting
- Ensure disk space available

**JWT token errors:**
- Verify JWT_SECRET is set
- Check token expiration
- Ensure proper Authorization header format

### Logs

View logs in Docker:
```bash
docker-compose logs api
docker-compose logs db
```