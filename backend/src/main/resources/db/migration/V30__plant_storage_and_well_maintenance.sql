ALTER TABLE well ADD COLUMN maintenance_decline_percent REAL NOT NULL DEFAULT 0.2 CHECK (maintenance_decline_percent BETWEEN 0 AND 100);
ALTER TABLE treatment_plant ADD COLUMN treated_gas_storage REAL NOT NULL DEFAULT 0 CHECK (treated_gas_storage >= 0);
