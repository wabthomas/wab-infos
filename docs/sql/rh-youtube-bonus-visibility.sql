-- The redaction administrator may hide the evaluated video bonus from collaborators' views.
ALTER TABLE redaction_rh.youtube_contributions
  ADD COLUMN IF NOT EXISTS bonus_visible BOOLEAN NOT NULL DEFAULT TRUE;

ALTER TABLE redaction_rh.youtube_contribution_events
  DROP CONSTRAINT IF EXISTS youtube_contribution_events_action_check;
ALTER TABLE redaction_rh.youtube_contribution_events
  ADD CONSTRAINT youtube_contribution_events_action_check
  CHECK (action IN ('claim','approve','reject','bonus','bonus_visibility'));