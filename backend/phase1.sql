ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS template text NOT NULL DEFAULT 'standard';
ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS layout jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS moderation jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE poster_results ADD COLUMN IF NOT EXISTS nickname text;
ALTER TABLE poster_results ADD COLUMN IF NOT EXISTS score integer NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS answers (
  campaign_id uuid NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  visitor_id uuid NOT NULL,
  question_id integer NOT NULL CHECK (question_id >= 0),
  option_id text NOT NULL,
  PRIMARY KEY (campaign_id, visitor_id, question_id)
);
CREATE INDEX IF NOT EXISTS answers_campaign_question_idx ON answers(campaign_id, question_id, option_id);

CREATE TABLE IF NOT EXISTS entries (
  campaign_id uuid NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  result_id uuid NOT NULL,
  code text NOT NULL CHECK (code ~ '^[A-F0-9]{6}$'),
  PRIMARY KEY (campaign_id, code),
  UNIQUE (campaign_id, result_id),
  FOREIGN KEY (campaign_id, result_id) REFERENCES poster_results(campaign_id, result_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS draws (
  id uuid PRIMARY KEY,
  campaign_id uuid NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  reason text,
  UNIQUE (campaign_id, id)
);

CREATE TABLE IF NOT EXISTS awards (
  campaign_id uuid NOT NULL,
  draw_id uuid NOT NULL,
  entry_code text NOT NULL,
  PRIMARY KEY (draw_id, entry_code),
  FOREIGN KEY (campaign_id, draw_id) REFERENCES draws(campaign_id, id) ON DELETE CASCADE,
  FOREIGN KEY (campaign_id, entry_code) REFERENCES entries(campaign_id, code) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS donations (
  id uuid PRIMARY KEY,
  campaign_id uuid NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  amount bigint NOT NULL CHECK (amount > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

UPDATE campaigns SET template = draft->>'template'
WHERE template = 'standard' AND jsonb_typeof(draft->'template') = 'string';

