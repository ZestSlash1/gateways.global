-- Migration: Add smtp_password to mailboxes for dynamic SMTP sender credential resolution
ALTER TABLE mailboxes ADD COLUMN IF NOT EXISTS smtp_password text;
