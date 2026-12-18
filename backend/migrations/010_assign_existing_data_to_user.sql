-- Migration: Assign all existing registrations to user ID 2 (Bisrat Mengistu)
-- This ensures all existing data has a proper owner before implementing data isolation

-- Update all registrations to be owned by user ID 2
UPDATE registrations 
SET created_by = 2 
WHERE created_by IS NULL OR created_by != 2;

-- Verify the update
SELECT 
    created_by,
    COUNT(*) as total_registrations
FROM registrations 
GROUP BY created_by;

-- Show user details for verification
SELECT 
    id,
    email,
    name,
    role
FROM users 
WHERE id = 2;
