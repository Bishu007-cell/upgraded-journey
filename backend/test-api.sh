#!/bin/bash
# Backend API Test Script

BASE_URL="http://localhost:5000/api"

echo "========================================="
echo "Testing Registration Form Builder API"
echo "========================================="
echo ""

# Test 1: Register a user
echo "1. Registering a new user..."
REGISTER_RESPONSE=$(curl -s -X POST "$BASE_URL/auth/register" \
  -H "Content-Type: application/json" \
  -d '{
    "email": "test@example.com",
    "password": "test123456",
    "name": "Test User"
  }')
echo "$REGISTER_RESPONSE" | jq .
echo ""

# Test 2: Login
echo "2. Logging in..."
LOGIN_RESPONSE=$(curl -s -X POST "$BASE_URL/auth/login" \
  -H "Content-Type: application/json" \
  -d '{
    "email": "test@example.com",
    "password": "test123456"
  }')
echo "$LOGIN_RESPONSE" | jq .

# Extract token
TOKEN=$(echo "$LOGIN_RESPONSE" | jq -r '.token')
echo "Token: $TOKEN"
echo ""

# Test 3: Get current user
echo "3. Getting current user info..."
curl -s -X GET "$BASE_URL/auth/me" \
  -H "Authorization: Bearer $TOKEN" | jq .
echo ""

# Test 4: Create a registration
echo "4. Creating a registration..."
CREATE_RESPONSE=$(curl -s -X POST "$BASE_URL/registrations" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "fullName": "John Doe",
    "email": "john.doe@example.com",
    "phoneNumber": "+1234567890",
    "sex": "male",
    "educationLevel": "degree",
    "educationPlace": "University of Example",
    "age": 30,
    "yearOfService": 5
  }')
echo "$CREATE_RESPONSE" | jq .
echo ""

# Test 5: Get all registrations
echo "5. Getting all registrations..."
curl -s -X GET "$BASE_URL/registrations?page=1&limit=10" \
  -H "Authorization: Bearer $TOKEN" | jq .
echo ""

echo "========================================="
echo "All tests completed!"
echo "========================================="
