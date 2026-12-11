-- CreateIndex
CREATE INDEX IF NOT EXISTS "document_embedding_idx"
ON "document"
USING ivfflat ("embedding" vector_cosine_ops)
WITH (lists = 100);
