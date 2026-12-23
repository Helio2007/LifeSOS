-- Keep three dirty beds for the demo floor (A-03 leftover, plus V9 T-03 and B-05).
UPDATE beds
SET status = 'AVAILABLE'
WHERE bed_number IN ('A-01', 'A-04')
  AND status = 'NEEDS_CLEANING';
