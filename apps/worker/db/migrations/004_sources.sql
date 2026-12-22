-- Sources that report the same story share a name, so two publishers can be counted (T072).
ALTER TABLE sources ADD COLUMN story TEXT;
