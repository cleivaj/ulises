-- Índice trigram para acelerar a busca case-insensitive por nome (contains/ILIKE).
-- Requer a extensão pg_trgm (disponível em Postgres standard, RDS, Neon, Supabase...).
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS "FileEntry_name_trgm_idx" ON "FileEntry" USING GIN (name gin_trgm_ops);
