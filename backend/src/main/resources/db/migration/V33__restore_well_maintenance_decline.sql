ALTER TABLE well
    ADD COLUMN maintenance_decline_percent REAL NOT NULL DEFAULT 0.2
    CHECK (maintenance_decline_percent BETWEEN 0 AND 100);
