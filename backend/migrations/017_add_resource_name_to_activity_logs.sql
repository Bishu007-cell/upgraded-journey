-- Migration 017: Add resource_name to user_activity_logs
-- This allows displaying meaningful names instead of just IDs in activity logs

ALTER TABLE user_activity_logs 
ADD COLUMN resource_name VARCHAR(255) NULL AFTER resource_id;

-- Add index for potential search optimization
ALTER TABLE user_activity_logs
ADD INDEX idx_resource_name (resource_name);
