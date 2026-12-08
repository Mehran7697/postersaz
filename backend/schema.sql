CREATE TABLE IF NOT EXISTS campaigns (
  id uuid PRIMARY KEY,
  draft jsonb NOT NULL,
  published jsonb
);
ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS ended boolean NOT NULL DEFAULT false;
ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS paused boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS poster_results (
  campaign_id uuid NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  visitor_id uuid NOT NULL,
  result_id uuid NOT NULL,
  PRIMARY KEY (campaign_id, result_id)
);
ALTER TABLE poster_results ADD COLUMN IF NOT EXISTS created_at timestamptz;
ALTER TABLE poster_results ALTER COLUMN created_at SET DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE poster_results ADD COLUMN IF NOT EXISTS thumbnail text;

CREATE TABLE IF NOT EXISTS campaign_events (
  campaign_id uuid NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  event_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('open','start','questions','design','download','card','color','ans','out')),
  label text NOT NULL,
  PRIMARY KEY (campaign_id, event_id)
);
CREATE INDEX IF NOT EXISTS poster_results_campaign_date_idx
  ON poster_results (campaign_id, created_at);
CREATE INDEX IF NOT EXISTS campaign_events_campaign_kind_idx
  ON campaign_events (campaign_id, kind);

CREATE INDEX IF NOT EXISTS poster_results_campaign_visitor_idx
  ON poster_results (campaign_id, visitor_id);
