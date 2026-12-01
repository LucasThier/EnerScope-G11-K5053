-- V29 ("expand" only): a comparison may now name an older simulation of a scenario, even one made before the scenario
-- changed. The item remembers it was already stale when saved, so the saved comparison keeps warning about it.
-- Every earlier item was saved from an up-to-date simulation, hence the default. Repeatable; nothing is dropped.

ALTER TABLE scenario_comparison_item ADD COLUMN IF NOT EXISTS stale_when_saved BOOLEAN NOT NULL DEFAULT FALSE;
