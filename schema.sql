-- Run once in the Neon SQL Editor. CHANGE THE TWO PASSWORDS FIRST.
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE TABLE IF NOT EXISTS users(
  id serial PRIMARY KEY,
  username text UNIQUE NOT NULL,
  password_hash text NOT NULL,
  role text NOT NULL CHECK(role IN('admin','operator'))
);
CREATE TABLE IF NOT EXISTS tokens(
  id serial PRIMARY KEY,
  token_no int NOT NULL,
  token_date date NOT NULL,
  name text NOT NULL,
  mobile text NOT NULL,
  place text NOT NULL,
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(token_date, token_no)
);
INSERT INTO users(username,password_hash,role) VALUES
 ('Admin', crypt('Admin@2027', gen_salt('bf')), 'admin'),
 ('operator', crypt('Oper@123', gen_salt('bf')), 'operator')
ON CONFLICT (username) DO NOTHING;

ALTER TABLE tokens ADD COLUMN IF NOT EXISTS gender text;
ALTER TABLE tokens ADD COLUMN IF NOT EXISTS attended boolean;
