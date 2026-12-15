CREATE INDEX IF NOT EXISTS "bidding_history_bidder_winner_event_idx"
  ON "bidding_history" ("bidder_document", "is_winner", "event_at" DESC);
