ALTER TABLE career_applications ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'new'
  CHECK (status IN ('new','reviewing','shortlisted','rejected','hired'));
