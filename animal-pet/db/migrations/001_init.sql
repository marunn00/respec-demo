CREATE TABLE IF NOT EXISTS pet_profile (
  id TEXT PRIMARY KEY,
  species TEXT NOT NULL CHECK (species IN ('dog', 'cat')),
  name TEXT NOT NULL,
  age_stage TEXT NOT NULL,
  size_or_coat TEXT NOT NULL,
  weight_kg REAL,
  neutered INTEGER NOT NULL DEFAULT 0,
  activity_level TEXT NOT NULL DEFAULT 'normal',
  region TEXT,
  focus_topics TEXT NOT NULL DEFAULT '[]',
  avatar_style TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS care_log (
  id TEXT PRIMARY KEY,
  pet_id TEXT NOT NULL REFERENCES pet_profile(id),
  kind TEXT NOT NULL,
  note TEXT,
  photo_hash TEXT,
  photo_valid INTEGER NOT NULL DEFAULT 0,
  local_date TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS health_observation (
  id TEXT PRIMARY KEY,
  pet_id TEXT NOT NULL REFERENCES pet_profile(id),
  triage TEXT NOT NULL CHECK (triage IN ('red', 'yellow', 'green')),
  symptoms TEXT NOT NULL,
  check_questions TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS training_routine (
  id TEXT PRIMARY KEY,
  pet_id TEXT NOT NULL REFERENCES pet_profile(id),
  card_id TEXT NOT NULL,
  accepted_at TEXT NOT NULL,
  completed_at TEXT,
  difficulty TEXT NOT NULL,
  UNIQUE (pet_id, card_id)
);

CREATE TABLE IF NOT EXISTS encyclopedia_unlock (
  pet_id TEXT NOT NULL REFERENCES pet_profile(id),
  card_id TEXT NOT NULL,
  unlocked_at TEXT NOT NULL,
  PRIMARY KEY (pet_id, card_id)
);

CREATE TABLE IF NOT EXISTS reward_ledger (
  id TEXT PRIMARY KEY,
  pet_id TEXT NOT NULL REFERENCES pet_profile(id),
  kind TEXT NOT NULL,
  ref_key TEXT NOT NULL,
  points INTEGER NOT NULL,
  xp INTEGER NOT NULL,
  local_date TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (pet_id, kind, ref_key)
);

CREATE TABLE IF NOT EXISTS chat_turn (
  id TEXT PRIMARY KEY,
  pet_id TEXT NOT NULL REFERENCES pet_profile(id),
  role TEXT NOT NULL,
  text TEXT NOT NULL,
  intent TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS vaccine_schedule (
  id TEXT PRIMARY KEY,
  pet_id TEXT NOT NULL REFERENCES pet_profile(id),
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  next_on TEXT NOT NULL,
  rrule TEXT
);

CREATE INDEX IF NOT EXISTS idx_care_pet_date ON care_log (pet_id, local_date);
CREATE INDEX IF NOT EXISTS idx_reward_pet_kind_date ON reward_ledger (pet_id, kind, local_date);
CREATE INDEX IF NOT EXISTS idx_obs_pet_time ON health_observation (pet_id, created_at);
