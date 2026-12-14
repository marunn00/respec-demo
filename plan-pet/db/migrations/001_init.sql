CREATE TABLE IF NOT EXISTS plan_profile (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  student_role TEXT NOT NULL DEFAULT 'high',
  personality TEXT NOT NULL DEFAULT 'steady' CHECK (personality IN ('crammer', 'steady', 'deep_focus', 'recovery')),
  favorite_subject TEXT NOT NULL DEFAULT '수학',
  weak_subject TEXT NOT NULL DEFAULT '영어',
  preferred_window TEXT NOT NULL DEFAULT 'evening' CHECK (preferred_window IN ('morning', 'afternoon', 'evening', 'night')),
  sleep_start TEXT NOT NULL DEFAULT '23:30',
  sleep_end TEXT NOT NULL DEFAULT '07:00',
  is_vacation INTEGER NOT NULL DEFAULT 0,
  exam_date TEXT,
  exam_title TEXT,
  avatar_style TEXT NOT NULL DEFAULT 'fox',
  pet_name TEXT NOT NULL DEFAULT '하루',
  onboarded INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS class_block (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('school', 'academy', 'fixed')),
  title TEXT NOT NULL,
  weekday INTEGER NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  start_min INTEGER NOT NULL,
  end_min INTEGER NOT NULL,
  buffer_before_min INTEGER NOT NULL DEFAULT 20,
  buffer_after_min INTEGER NOT NULL DEFAULT 20,
  locked INTEGER NOT NULL DEFAULT 1,
  quote_span TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS capture_draft (
  id INTEGER PRIMARY KEY,
  source_type TEXT NOT NULL,
  title TEXT NOT NULL,
  due_at TEXT,
  quote_span TEXT NOT NULL,
  weekday INTEGER,
  start_min INTEGER,
  end_min INTEGER,
  kind TEXT,
  buffer_before_min INTEGER NOT NULL DEFAULT 0,
  buffer_after_min INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'dismissed')),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS study_block (
  id INTEGER PRIMARY KEY,
  date TEXT NOT NULL,
  subject TEXT NOT NULL,
  planned_min INTEGER NOT NULL,
  actual_min INTEGER NOT NULL DEFAULT 0,
  block_type TEXT NOT NULL CHECK (block_type IN ('warmup', 'deep_work', 'standard', 'comeback', 'review')),
  status TEXT NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'running', 'completed', 'skipped')),
  start_min INTEGER,
  started_at TEXT,
  ended_at TEXT,
  away_min INTEGER NOT NULL DEFAULT 0,
  extended_min INTEGER NOT NULL DEFAULT 0,
  verification_tier INTEGER,
  verification_meta_json TEXT,
  reason_text TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS subject_affinity (
  subject TEXT PRIMARY KEY,
  score INTEGER NOT NULL DEFAULT 0,
  extensions INTEGER NOT NULL DEFAULT 0,
  completions INTEGER NOT NULL DEFAULT 0,
  questions INTEGER NOT NULL DEFAULT 0,
  positive_reflections INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS pdf_snapshot (
  id INTEGER PRIMARY KEY,
  file_name TEXT NOT NULL,
  page_count INTEGER NOT NULL,
  annots_hash_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS reward_ledger (
  id INTEGER PRIMARY KEY,
  pet_id INTEGER NOT NULL DEFAULT 1,
  kind TEXT NOT NULL,
  ref_key TEXT NOT NULL,
  points INTEGER NOT NULL,
  meta_json TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (pet_id, kind, ref_key)
);

CREATE TABLE IF NOT EXISTS chat_turn (
  id INTEGER PRIMARY KEY,
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  source TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS meeting_poll (
  id INTEGER PRIMARY KEY,
  date TEXT NOT NULL,
  start_min INTEGER NOT NULL,
  end_min INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('busy', 'free')),
  created_at TEXT NOT NULL
);
