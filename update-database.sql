-- Run once in the Neon SQL Editor before deploying this update
ALTER TABLE tokens ADD COLUMN IF NOT EXISTS gender text;
UPDATE tokens SET gender = CASE WHEN ((token_no - 1) / 100) % 2 = 0 THEN 'male' ELSE 'female' END WHERE gender IS NULL;

-- Attendance
ALTER TABLE tokens ADD COLUMN IF NOT EXISTS attended boolean;
