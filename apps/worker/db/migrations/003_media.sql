-- What is in each photo and where its subject sits (T032).
ALTER TABLE assets ADD COLUMN description TEXT;
ALTER TABLE assets ADD COLUMN focus_x REAL;  -- 0 to 1 from the left
ALTER TABLE assets ADD COLUMN focus_y REAL;  -- 0 to 1 from the top
ALTER TABLE assets ADD COLUMN has_people BOOLEAN;
ALTER TABLE assets ADD COLUMN has_text BOOLEAN;
-- A photo showing people is used only once the owner says they agreed.
ALTER TABLE assets ADD COLUMN consent BOOLEAN NOT NULL DEFAULT false;
