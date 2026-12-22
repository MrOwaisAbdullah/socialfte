-- Faces and main subject of each photo, so no layout cuts or covers them (T064).
ALTER TABLE assets ADD COLUMN protect JSONB;
