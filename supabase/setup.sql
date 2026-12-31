-- Run this once in Supabase: SQL Editor -> New query -> paste -> Run.
-- It is safe to run again; existing tables and data are kept.

-- Admin passwords set through "Forgot password" (stored hashed).
CREATE TABLE IF NOT EXISTS admin_credentials (
  admin_id TEXT PRIMARY KEY,
  password_hash TEXT NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE admin_credentials ENABLE ROW LEVEL SECURITY;

-- Website visitor tracking.
CREATE TABLE IF NOT EXISTS site_visits (
  id BIGSERIAL PRIMARY KEY,
  visitor_id TEXT,
  path TEXT DEFAULT '/',
  referrer TEXT,
  ip TEXT,
  country TEXT,
  city TEXT,
  user_agent TEXT,
  device TEXT,
  browser TEXT,
  os TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_site_visits_created ON site_visits(created_at DESC);

-- Abstract reviewers (they register themselves at /reviewer).
CREATE TABLE IF NOT EXISTS reviewers (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  affiliation TEXT,
  expertise TEXT,
  password_hash TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE reviewers ENABLE ROW LEVEL SECURITY;

-- Which abstract (registration) is assigned to which reviewer, and the review.
CREATE TABLE IF NOT EXISTS review_assignments (
  id BIGSERIAL PRIMARY KEY,
  registration_id TEXT NOT NULL,
  reviewer_id BIGINT NOT NULL REFERENCES reviewers(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'Assigned',
  recommendation TEXT,
  comments_to_author TEXT,
  comments_to_organizer TEXT,
  assigned_at TIMESTAMPTZ DEFAULT NOW(),
  submitted_at TIMESTAMPTZ,
  sent_to_author_at TIMESTAMPTZ,
  UNIQUE (registration_id, reviewer_id)
);
CREATE INDEX IF NOT EXISTS idx_review_assignments_registration ON review_assignments(registration_id);
ALTER TABLE review_assignments ENABLE ROW LEVEL SECURITY;

-- Settings edited in the admin dashboard (presentation upload link, due date, Google Sheet link).
CREATE TABLE IF NOT EXISTS site_settings (
  key TEXT PRIMARY KEY,
  value TEXT,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE site_settings ENABLE ROW LEVEL SECURITY;

-- When the presenter was last asked to upload their presentation file.
ALTER TABLE registrations ADD COLUMN IF NOT EXISTS presentation_requested_at TIMESTAMPTZ;

-- When the secretariat confirmed the presenter's slides arrived (ticked in the admin dashboard).
ALTER TABLE registrations ADD COLUMN IF NOT EXISTS presentation_received_at TIMESTAMPTZ;
