CREATE TABLE golf_rounds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  play_day date NOT NULL,
  attempt integer NOT NULL CHECK (attempt BETWEEN 1 AND 3),
  course text NOT NULL,
  state text NOT NULL DEFAULT 'active' CHECK (state IN ('active','aborted','finished','invalid')),
  started_at timestamptz NOT NULL DEFAULT now(),
  score integer,
  replay jsonb,
  UNIQUE (user_id, play_day, attempt),
  CHECK ((state IN ('finished','invalid') AND score IS NOT NULL AND score BETWEEN 8 AND 80 AND replay IS NOT NULL)
    OR (state IN ('active','aborted') AND score IS NULL AND replay IS NULL))
);
CREATE UNIQUE INDEX golf_active ON golf_rounds (user_id, play_day) WHERE state = 'active';
CREATE INDEX golf_scores ON golf_rounds (play_day, course, score, started_at, id) WHERE state = 'finished';

CREATE TABLE golf_bans (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  banned_by uuid REFERENCES users(id) ON DELETE SET NULL,
  banned_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE golf_reports (
  round_id uuid NOT NULL REFERENCES golf_rounds(id) ON DELETE CASCADE,
  reporter uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (round_id, reporter)
);
