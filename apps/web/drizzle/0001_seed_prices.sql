-- List prices in USD per million tokens (spec §5): input, output, cache read, 5-minute write, 1-hour write.
INSERT INTO "prices" ("model_pattern", "input", "output", "cache_read", "cache_write_5m", "cache_write_1h", "fast_multiplier") VALUES
  ('claude-fable-5-2', 8, 40, 0.20, 10, 16, 2),
  ('claude-fable-5-1', 10, 50, 0.25, 12.5, 20, 2),
  ('claude-fable-5', 10, 50, 1.00, 12.5, 20, 2),
  ('claude-opus-5-5', 4, 20, 0.20, 5, 8, 2),
  ('claude-opus-5', 5, 25, 0.50, 6.25, 10, 2),
  ('claude-opus-4-8', 5, 25, 0.50, 6.25, 10, 2),
  ('claude-opus-4-7', 5, 25, 0.50, 6.25, 10, 2),
  ('claude-opus-4-6', 5, 25, 0.50, 6.25, 10, 2),
  ('claude-sonnet-5-5', 2, 10, 0.10, 2.5, 4, 2),
  ('claude-sonnet-5', 2, 10, 0.20, 2.5, 4, 2),
  ('claude-sonnet-4-6', 3, 15, 0.30, 3.75, 6, 2),
  ('claude-haiku-5-5', 0.10, 0.50, 0.01, 0.125, 0.20, 2),
  ('claude-haiku-4-5', 1, 5, 0.10, 1.25, 2, 2)
ON CONFLICT ("model_pattern") DO NOTHING;
