# Registration Form Builder - Backend

Node.js backend API for the registration form builder application with PostgreSQL database.

## Features

- **Authentication**: JWT-based authentication with refresh tokens
- **Registration Management**: Full CRUD operations for registration records
- **Bulk Upload**: Excel file upload for bulk registration processing
- **Data Export**: Export registrations to Excel format
- **Security**: Helmet, CORS, rate limiting, input validation
- **Logging**: Winston logger with development and production configurations

## Tech Stack

- **Runtime**: Node.js (ES Modules)
- **Framework**: Express.js
- **Database**: PostgreSQL 14+
- **Authentication**: JWT (jsonwebtoken) + bcrypt
- **Validation**: Joi
- **File Processing**: Multer + xlsx
- **Security**: Helmet, CORS, express-rate-limit

## Prerequisites

- Node.js 18+ and npm
- PostgreSQL 14+
- Git

## Installation

### 1. Install Dependencies

```bash
cd backend
npm install
```

### 2. Database Setup

The backend uses PostgreSQL through `DATABASE_URL` in `backend/.env`.

Confirm the active database settings before migrating:

```powershell
cd backend
Get-Content .env | Select-String "DB_PROVIDER|DATABASE_URL|DB_SSL"
```

The optimized initial schema is PostgreSQL-compatible and can be applied with:

```powershell
npm install
npm run db:migrate:optimized
```

The migration reads `DATABASE_URL` and `DB_SSL` from `backend/.env`, creates the complete optimized schema, applies PostgreSQL migrations 032-050, indexes, default form data, budgeting tables, template groups, department logos, phone signup support, and audit functions, and is safe to run again.

Phone signup uses SMSGate. Configure `SMS_GATEWAY_URL`, `SMS_GATEWAY_USERNAME`, `SMS_GATEWAY_PASSWORD`, and `SMS_GATEWAY_DEVICE_ID` in the server environment. The gateway sends OTP messages through `POST /3rdparty/v1/messages` using Basic Auth. Email signup remains available through SMTP.

SMSGate sends from the SIM installed in the configured Android device. `SMS_GATEWAY_SENDER_PHONE` documents that SIM number; it is not sent as a `from` request field because SMSGate does not support overriding the SIM sender. Phone recipients are normalized to E.164 format, for example `251919608379` becomes `+251919608379`.

To seed or repair the superadmin account:

```powershell
npm run db:seed:superadmin
```

This applies [seeds/001_superadmin.sql](seeds/001_superadmin.sql) to the database configured by `DATABASE_URL`. It creates or updates `lema@gmail.com` as an active `superadmin`; the password is stored as a bcrypt hash.

For the current local database, the relevant values are:

```env
DB_PROVIDER=postgres
DATABASE_URL=postgresql://postgres:your_password@localhost:5432/plan_db
DB_SSL=false
```

### 3. Environment Configuration

```bash
# Copy example environment file
cp .env.example .env

# Edit .env with your configuration
nano .env
```

**Required environment variables:**

```env
DB_PROVIDER=postgres
DATABASE_URL=postgresql://postgres:your_password@localhost:5432/plan_db
DB_SSL=false
DB_PASSWORD=your_password

JWT_SECRET=your_super_secret_jwt_key_change_this_in_production
JWT_REFRESH_SECRET=your_super_secret_refresh_key_change_this_in_production

CORS_ORIGIN=http://localhost:5173
```

### 4. Start the Server

```bash
# Development mode with auto-reload
npm run dev

# Production mode
npm start
```

The server will start on `http://localhost:5000` (or your configured PORT).

### Smoke Test

Start the backend in one terminal, then run the read-only API smoke test from a second terminal:

```powershell
cd backend
$env:SMOKE_ADMIN_EMAIL = "lema@gmail.com"
$env:SMOKE_ADMIN_PASSWORD = "your-superadmin-password"
npm run test:smoke
```

The test uses `SMOKE_BASE_URL` when set, otherwise `http://localhost:5000/api`. It checks the health endpoint, superadmin login, authenticated user lookup, form templates, organization units, and registration statistics. It does not create or modify application data.

## API Documentation

### Base URL

```
http://localhost:5000/api
```

### Authentication Endpoints

#### Register User
```http
POST /api/auth/register
Content-Type: application/json

{
  "email": "user@example.com",
  "password": "password123",
  "name": "John Doe"
}
```

#### Login
```http
POST /api/auth/login
Content-Type: application/json

{
  "email": "user@example.com",
  "password": "password123"
}
```

Response includes `token` and `refreshToken`.

#### Get Current User
```http
GET /api/auth/me
Authorization: Bearer <token>
```

#### Refresh Token
```http
POST /api/auth/refresh
Content-Type: application/json

{
  "refreshToken": "<refresh_token>"
}
```

#### Logout
```http
POST /api/auth/logout
Authorization: Bearer <token>
Content-Type: application/json

{
  "refreshToken": "<refresh_token>"
}
```

### Registration Endpoints

All registration endpoints require authentication.

#### Create Registration
```http
POST /api/registrations
Authorization: Bearer <token>
Content-Type: application/json

{
  "fullName": "John Doe",
  "email": "john@example.com",
  "phoneNumber": "+1234567890",
  "sex": "male",
  "educationLevel": "degree",
  "educationPlace": "University of Example",
  "age": 30,
  "yearOfService": 5
}
```

#### Get All Registrations (Paginated)
```http
GET /api/registrations?page=1&limit=10&search=john&sortBy=created_at&order=desc
Authorization: Bearer <token>
```

#### Get Single Registration
```http
GET /api/registrations/:id
Authorization: Bearer <token>
```

#### Update Registration
```http
PUT /api/registrations/:id
Authorization: Bearer <token>
Content-Type: application/json

{
  "fullName": "John Updated",
  "age": 31
}
```

#### Delete Registration
```http
DELETE /api/registrations/:id
Authorization: Bearer <token>
```

#### Export to Excel
```http
GET /api/registrations/export/excel?search=
Authorization: Bearer <token>
```

### Upload Endpoints

#### Bulk Upload
```http
POST /api/upload/bulk
Authorization: Bearer <token>
Content-Type: multipart/form-data

file: <excel_file>
```

#### Download Template
```http
GET /api/upload/template
Authorization: Bearer <token>
```

## Excel File Format

For bulk uploads, use the following column headers:

- Full Name
- Email
- Phone
- Sex (male/female)
- Education Level (degree/masters/phd)
- Education Place
- Age (18-100)
- Year of Service (1-40)

Download the template from `/api/upload/template` for reference.

## Error Handling

All errors follow this format:

```json
{
  "success": false,
  "error": {
    "message": "Error description",
    "code": "ERROR_CODE",
    "details": []
  }
}
```

Common error codes:
- `VALIDATION_ERROR`: Invalid input data
- `INVALID_TOKEN`: JWT token is invalid
- `TOKEN_EXPIRED`: JWT token has expired
- `DUPLICATE_ENTRY`: Record already exists
- `NOT_FOUND`: Resource not found
- `RATE_LIMIT_EXCEEDED`: Too many requests

## Project Structure

```
backend/
├── src/
│   ├── config/          # Configuration files
│   ├── controllers/     # Request handlers
│   ├── middleware/      # Custom middleware
│   ├── models/          # Database models
│   ├── routes/          # API routes
│   ├── services/        # Business logic
│   ├── utils/           # Utility functions
│   └── app.js           # Express app setup
├── migrations/          # Database migrations
├── uploads/             # Temporary file storage
├── .env.example         # Environment template
├── package.json
└── server.js            # Entry point
```

## Security Features

- **Password Hashing**: bcrypt with salt rounds
- **JWT Authentication**: Access and refresh tokens
- **Rate Limiting**: 100 requests per 15 minutes
- **CORS**: Configured for frontend origin
- **Helmet**: Security headers
- **Input Validation**: Joi schemas for all inputs
- **SQL Injection Prevention**: Parameterized queries

## Development

```bash
# Run in development mode with auto-reload
npm run dev

# Lint code
npm run lint
```

## Production Deployment

1. Set `NODE_ENV=production` in `.env`
2. Use strong JWT secrets
3. Configure proper CORS origins
4. Set up MySQL with proper user permissions
5. Use a process manager like PM2:

```bash
npm install -g pm2
pm2 start server.js --name registration-api
pm2 save
pm2 startup
```

## Troubleshooting

### Database Connection Issues

- Verify MySQL is running: `sudo systemctl status mysql`
- Check credentials in `.env`
- Ensure database exists: `SHOW DATABASES;`

### Port Already in Use

Change the `PORT` in `.env` file.

### File Upload Issues

- Check `uploads/` directory exists and is writable
- Verify `MAX_FILE_SIZE` in `.env`
- checking the status of the vercel deployment still

## License

ISC
