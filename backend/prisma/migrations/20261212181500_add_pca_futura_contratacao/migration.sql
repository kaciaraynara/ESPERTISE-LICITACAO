-- Adiciona tipo PCA_FUTURA_CONTRATACAO ao enum DeadlineType e garante unicidade por empresa/item do PCA
ALTER TYPE "DeadlineType" ADD VALUE IF NOT EXISTS 'PCA_FUTURA_CONTRATACAO';

CREATE UNIQUE INDEX IF NOT EXISTS "deadlines_company_pca_unique_idx"
  ON "deadlines" ("company_id", "source", "source_reference")
  WHERE "source" = 'pca_monitor' AND "source_reference" IS NOT NULL;
