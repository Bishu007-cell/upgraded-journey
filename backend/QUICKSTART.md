# Quick Start Guide

## Backend Setup

### 1. Install Dependencies
```bash
cd backend
npm install
```

### 2. Setup Database
```bash
# Create database
mysql -u root -p -e "CREATE DATABASE registration_db;"

# Run migrations
mysql -u root -p registration_db < migrations/001_create_users_table.sql
mysql -u root -p registration_db < migrations/002_create_registrations_table.sql
mysql -u root -p registration_db < migrations/003_create_upload_history_table.sql
```

### 3. Configure Environment
```bash
cp .env.example .env
# Edit .env with your database credentials
```

### 4. Start Server
```bash
npm run dev
```

Server runs on http://localhost:5000

## Testing the API

### 1. Register a User
```bash
curl -X POST http://localhost:5000/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","password":"test123","name":"Test User"}'
```

### 2. Login
```bash
curl -X POST http://localhost:5000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","password":"test123"}'
```

Save the `token` from the response.

### 3. Create Registration
```bash
curl -X POST http://localhost:5000/api/registrations \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -d '{
    "fullName":"John Doe",
    "email":"john@example.com",
    "phoneNumber":"+1234567890",
    "sex":"male",
    "educationLevel":"degree",
    "educationPlace":"University",
    "age":30,
    "yearOfService":5
  }'
```

### 4. Get Registrations
```bash
curl http://localhost:5000/api/registrations \
  -H "Authorization: Bearer YOUR_TOKEN"
```

## Frontend Integration

Update your frontend `.env` or configuration:

```env
VITE_API_BASE_URL=http://localhost:5000/api
```

Replace the mock authentication in `AuthContext.tsx` with real API calls to the backend.
