-- Rebuilt from the Spark inventory, never used as a work queue.
CREATE TABLE snapshot(as_of TEXT, heuristic TEXT, target_bsgen TEXT);
CREATE TABLE song(
  id TEXT PRIMARY KEY, source TEXT NOT NULL, source_hash TEXT, priority TEXT NOT NULL,
  popularity_rank INTEGER, state TEXT, analysis TEXT, bsgen TEXT, base_sha TEXT,
  base_date TEXT, analysis_version TEXT
) WITHOUT ROWID;
CREATE TABLE selector(mode TEXT, lane TEXT, knees INTEGER, PRIMARY KEY(mode,lane,knees)) WITHOUT ROWID;
CREATE TABLE observed(
  id TEXT, mode TEXT, lane TEXT, knees INTEGER, base_sha TEXT, package_sha TEXT,
  created_at TEXT, bsgen TEXT, heuristic TEXT, profile TEXT, converter TEXT,
  mode_version TEXT, lane_version TEXT, knees_version TEXT, source_hash TEXT,
  PRIMARY KEY(id,mode,lane,knees,package_sha)
) WITHOUT ROWID;
CREATE TABLE current_selection(
  id TEXT, mode TEXT, lane TEXT, knees INTEGER, package_sha TEXT,
  PRIMARY KEY(id,mode,lane,knees)
) WITHOUT ROWID;
CREATE VIEW variants AS
SELECT s.id,s.source,s.priority,s.analysis,s.bsgen AS base_bsgen,
       p.mode,p.lane,p.knees,'selected-v1' AS profile,t.heuristic AS target_heuristic,
       CASE WHEN c.package_sha IS NOT NULL THEN 'recorded' WHEN c.id IS NOT NULL THEN 'ledger-only'
            WHEN s.analysis='analyzed' THEN 'pending' ELSE 'unconfirmed-base' END AS status,
       CASE WHEN c.id IS NOT NULL THEN t.heuristic END AS heuristic,
       o.package_sha,o.created_at,o.converter,o.mode_version,o.lane_version,o.knees_version
FROM song s CROSS JOIN selector p CROSS JOIN snapshot t
LEFT JOIN current_selection c ON (s.id,p.mode,p.lane,p.knees)=(c.id,c.mode,c.lane,c.knees)
LEFT JOIN observed o ON (c.id,c.mode,c.lane,c.knees,c.package_sha)=(o.id,o.mode,o.lane,o.knees,o.package_sha);
CREATE VIEW remaining_by_priority AS
SELECT source,priority,analysis,count(*) AS songs,18*count(*)-sum(ready) AS remaining
FROM (SELECT s.*, (SELECT count(*) FROM current_selection c WHERE c.id=s.id) AS ready FROM song s)
GROUP BY source,priority,analysis;
CREATE VIEW remaining_by_variant AS
SELECT source,mode,lane,knees,status,count(*) AS remaining FROM variants
WHERE status IN ('pending','unconfirmed-base') GROUP BY source,mode,lane,knees,status;
CREATE VIEW version_gaps AS
SELECT o.*,CASE WHEN o.base_sha<>s.base_sha THEN 'other base'
 WHEN o.bsgen<>t.target_bsgen THEN 'other bsgen' WHEN o.heuristic<>t.heuristic THEN 'other heuristic'
 WHEN o.heuristic IS NULL OR o.bsgen IS NULL OR o.base_sha IS NULL OR s.base_sha IS NULL THEN 'unknown'
 ELSE 'matches' END AS comparison
FROM observed o JOIN song s USING(id) CROSS JOIN snapshot t;
-- Receipt overlay only: ranked manifests must still see the frozen variants view.
CREATE TABLE spark_stage(
  id TEXT, mode TEXT, lane TEXT, knees INTEGER, base_sha TEXT, bsgen TEXT, heuristic TEXT,
  chart_key TEXT NOT NULL, object_key TEXT NOT NULL, package_sha TEXT NOT NULL, host TEXT, path TEXT,
  PRIMARY KEY(id,mode,lane,knees,base_sha)
) WITHOUT ROWID;
CREATE TABLE spark_serving(
  chart_key TEXT PRIMARY KEY, id TEXT, object_key TEXT, package_sha TEXT, size_bytes INTEGER, served_at TEXT
) WITHOUT ROWID;
CREATE VIEW spark_coverage AS
SELECT a.*,s.priority,CASE WHEN h.chart_key IS NULL THEN 'staged' ELSE 'hosted' END AS status,
       h.size_bytes,h.served_at
FROM spark_stage a JOIN song s USING(id,base_sha,bsgen) CROSS JOIN snapshot t
LEFT JOIN spark_serving h USING(chart_key,id,object_key,package_sha)
WHERE s.source='catalog' AND s.analysis='analyzed' AND a.bsgen=t.target_bsgen AND a.heuristic=t.heuristic;
CREATE TABLE cover_object(id TEXT,source_hash TEXT,pixels INTEGER,object_key TEXT,sha256 TEXT,
 size_bytes INTEGER,created_at TEXT,encoder_version TEXT,PRIMARY KEY(id,source_hash,pixels)) WITHOUT ROWID;
CREATE VIEW covers AS
WITH sizes(pixels) AS (VALUES(128),(256),(512))
SELECT s.id,s.source,s.source_hash,s.priority,z.pixels,
 CASE WHEN o.object_key IS NOT NULL THEN 'listed' WHEN s.source_hash IS NULL THEN 'unknown-hash'
 ELSE 'not-observed' END AS status,o.object_key,o.sha256,o.size_bytes,o.created_at,o.encoder_version
FROM song s CROSS JOIN sizes z LEFT JOIN cover_object o
 ON (s.id,s.source_hash,z.pixels)=(o.id,o.source_hash,o.pixels);
CREATE VIEW remaining_covers AS
SELECT source,priority,pixels,status,count(*) AS remaining FROM covers
WHERE status<>'listed' GROUP BY source,priority,pixels,status;
