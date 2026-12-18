-- Migration 018: Add details to user_activity_logs
-- This allows storing property changes (old/new values) in activity logs

ALTER TABLE user_activity_logs 
ADD COLUMN details JSON NULL AFTER resource_name;
