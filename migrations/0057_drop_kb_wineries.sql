-- The wineries table goes (D-02). The producer field searches the static list
-- `apps/web/public/library/wineries.json` (Wikidata and OpenStreetMap) in the
-- browser, offline too; since the previous release the API neither answers a
-- winery search nor loads this table, so nothing reads it. Dropped one release
-- after it stopped being used, so a Worker still running the old code never
-- met a missing table.
DROP INDEX IF EXISTS idx_kb_wineries_country;
DROP TABLE IF EXISTS kb_wineries;
