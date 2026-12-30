import { prisma } from "@/lib/prisma"
import { generateEmbedding } from "@/lib/gemini"
import { DocumentVisibility } from "@/lib/rbac"

export interface SearchResult {
  id: string
  content: string
  metadata: Record<string, unknown> | null
  similarity: number
  matchType?: "hybrid" | "semantic" | "keyword"
  semanticScore?: number
  keywordScore?: number
  rrfScore?: number
}

export interface KeywordTerm {
  term: string
  weight: number
  isSpecific: boolean
}

interface SemanticCandidate {
  id: string
  content: string
  metadata: Record<string, unknown> | null
  similarity: number
}

interface KeywordCandidate {
  id: string
  content: string
  metadata: Record<string, unknown> | null
  keywordScore: number
}

const MAX_KEYWORDS = 12
const DEFAULT_RRF_K = 60

const THAI_SEGMENTER = new Intl.Segmenter("th", { granularity: "word" })
const THAI_CHAR_REGEX = /[\u0E00-\u0E7F]/
const SPECIFIC_TOKEN_REGEX = /[a-z0-9]+(?:[-_./][a-z0-9]+)*/gi

const THAI_STOP_WORDS = new Set([
  "ครับ",
  "ค่ะ",
  "คะ",
  "นะครับ",
  "นะคะ",
  "นะ",
  "ไหม",
  "มั้ย",
  "เหรอ",
  "หรือ",
  "อะไร",
  "บ้าง",
  "ไหน",
  "ใคร",
  "เมื่อไหร่",
  "เท่าไหร่",
  "เท่าไร",
  "เท่า",
  "ไหร่",
  "กี่",
  "ยังไง",
  "ยัง",
  "ไง",
  "อย่างไร",
  "ทำไม",
  "ที่",
  "ของ",
  "ใน",
  "และ",
  "กับ",
  "จาก",
  "ให้",
  "ได้",
  "มี",
  "เป็น",
  "คือ",
  "อยู่",
  "จะ",
  "ก็",
  "แล้ว",
  "ไม่",
  "ว่า",
  "นี้",
  "นั้น",
  "นี่",
  "นั่น",
  "ช่วย",
  "บอก",
  "ขอ",
  "อยาก",
  "รู้",
  "ทราบ",
  "หน่อย",
  "ด้วย",
  "เลย",
  "มาก",
  "ครับผม",
])

const ENGLISH_STOP_WORDS = new Set([
  "the",
  "is",
  "are",
  "was",
  "were",
  "what",
  "how",
  "where",
  "when",
  "who",
  "why",
  "can",
  "could",
  "would",
  "should",
  "do",
  "does",
  "did",
  "for",
  "and",
  "or",
  "in",
  "on",
  "at",
  "to",
  "of",
  "with",
  "from",
  "by",
  "about",
  "please",
  "tell",
  "me",
])

export function extractKeywords(query: string): KeywordTerm[] {
  const termMap = new Map<string, KeywordTerm>()

  // A. ดึงรหัสสินค้า ตัวเลข และคำภาษาอังกฤษ (ให้น้ำหนักสูงกว่า)
  const specificMatches = query.match(SPECIFIC_TOKEN_REGEX) ?? []
  for (const rawToken of specificMatches) {
    const token = rawToken.toLowerCase()
    if (token.length < 2 || ENGLISH_STOP_WORDS.has(token)) continue
    termMap.set(token, { term: token, weight: 2.0, isSpecific: true })
  }

  // B. ตัดคำภาษาไทยด้วย Intl.Segmenter("th") และกรอง Stop Words
  for (const segment of THAI_SEGMENTER.segment(query)) {
    if (!segment.isWordLike) continue
    const token = segment.segment.trim()
    if (
      token.length < 2 ||
      !THAI_CHAR_REGEX.test(token) ||
      THAI_STOP_WORDS.has(token)
    ) {
      continue
    }
    if (!termMap.has(token)) {
      termMap.set(token, { term: token, weight: 1.0, isSpecific: false })
    }
  }

  return Array.from(termMap.values())
    .sort((a, b) => {
      if (a.isSpecific !== b.isSpecific) return a.isSpecific ? -1 : 1
      return b.term.length - a.term.length
    })
    .slice(0, MAX_KEYWORDS)
}

export function fuseWithRRF(
  semanticResults: SemanticCandidate[],
  keywordResults: KeywordCandidate[],
  options: { topK: number; totalTermWeight: number; rrfK?: number }
): SearchResult[] {
  const { topK, totalTermWeight, rrfK = DEFAULT_RRF_K } = options
  const merged = new Map<
    string,
    {
      id: string
      content: string
      metadata: Record<string, unknown> | null
      semanticRank?: number
      keywordRank?: number
      semanticScore?: number
      keywordScore?: number
    }
  >()

  semanticResults.forEach((doc, idx) => {
    merged.set(doc.id, {
      id: doc.id,
      content: doc.content,
      metadata: doc.metadata,
      semanticRank: idx + 1,
      semanticScore: Number(doc.similarity),
    })
  })

  keywordResults.forEach((doc, idx) => {
    const existing = merged.get(doc.id)
    if (existing) {
      existing.keywordRank = idx + 1
      existing.keywordScore = Number(doc.keywordScore)
    } else {
      merged.set(doc.id, {
        id: doc.id,
        content: doc.content,
        metadata: doc.metadata,
        keywordRank: idx + 1,
        keywordScore: Number(doc.keywordScore),
      })
    }
  })

  const denominator = Math.max(totalTermWeight, 1)

  return Array.from(merged.values())
    .map((entry): SearchResult => {
      const hasSemantic = entry.semanticRank !== undefined
      const hasKeyword = entry.keywordRank !== undefined
      const rrfScore =
        (hasSemantic ? 1 / (rrfK + entry.semanticRank!) : 0) +
        (hasKeyword ? 1 / (rrfK + entry.keywordRank!) : 0)

      const matchType: SearchResult["matchType"] =
        hasSemantic && hasKeyword
          ? "hybrid"
          : hasSemantic
            ? "semantic"
            : "keyword"

      const keywordRatio = hasKeyword
        ? Math.min(1, (entry.keywordScore ?? 0) / denominator)
        : 0

      let similarity: number
      if (matchType === "hybrid") {
        similarity = Math.min(
          0.99,
          (entry.semanticScore ?? 0) + Math.min(0.15, keywordRatio * 0.15)
        )
      } else if (matchType === "semantic") {
        similarity = entry.semanticScore ?? 0
      } else {
        similarity = 0.35 + keywordRatio * 0.5
      }

      return {
        id: entry.id,
        content: entry.content,
        metadata: entry.metadata,
        similarity,
        matchType,
        ...(entry.semanticScore !== undefined
          ? { semanticScore: entry.semanticScore }
          : {}),
        ...(entry.keywordScore !== undefined
          ? { keywordScore: entry.keywordScore }
          : {}),
        rrfScore,
      }
    })
    .sort((a, b) => {
      const rrfDiff = (b.rrfScore ?? 0) - (a.rrfScore ?? 0)
      if (rrfDiff !== 0) return rrfDiff
      return b.similarity - a.similarity
    })
    .slice(0, topK)
}

async function semanticSearch(
  query: string,
  candidateLimit: number,
  matchThreshold: number,
  allowedVisibilities: DocumentVisibility[]
): Promise<SemanticCandidate[]> {
  // 1. แปลงคำถามเป็น Embedding ด้วย taskType: RETRIEVAL_QUERY
  const queryEmbedding = await generateEmbedding(query, "RETRIEVAL_QUERY")

  // แปลง embedding array เป็น string format ที่ pgVector ต้องการ: [0.1, 0.2, ...]
  const embeddingStr = `[${queryEmbedding.join(",")}]`

  // 2. ค้นหาด้วย Cosine Similarity + filter ด้วย threshold และ visibility
  const rows = await prisma.$queryRaw<
    Array<{
      id: string
      content: string
      metadata: Record<string, unknown> | null
      similarity: number | string
    }>
  >`
    SELECT
      id,
      content,
      metadata,
      1 - (embedding <=> ${embeddingStr}::vector) AS similarity
    FROM document
    WHERE embedding IS NOT NULL
      AND COALESCE(metadata->>'visibility', 'public') = ANY(${allowedVisibilities}::text[])
      AND 1 - (embedding <=> ${embeddingStr}::vector) >= ${matchThreshold}
    ORDER BY embedding <=> ${embeddingStr}::vector
    LIMIT ${candidateLimit}
  `

  return rows.map((row) => ({
    id: row.id,
    content: row.content,
    metadata: row.metadata,
    similarity: Number(row.similarity),
  }))
}

async function keywordSearch(
  query: string,
  keywords: KeywordTerm[],
  candidateLimit: number,
  allowedVisibilities: DocumentVisibility[]
): Promise<KeywordCandidate[]> {
  if (keywords.length === 0) {
    return []
  }

  const terms = keywords.map((k) => k.term)
  const weights = keywords.map((k) => k.weight)
  const normalizedQuery = query.trim().toLowerCase()
  const exactPhrase = normalizedQuery.length >= 3 ? normalizedQuery : ""
  const minKeywordScore = keywords.length >= 2 ? 2.0 : 1.0

  // ใช้ POSITION แทน ILIKE เพื่อหลีกเลี่ยงปัญหา wildcard % และ _ ในรหัสสินค้า
  const rows = await prisma.$queryRaw<
    Array<{
      id: string
      content: string
      metadata: Record<string, unknown> | null
      keyword_score: number | string
      matched_terms: bigint | number | string
    }>
  >`
    WITH ranked AS (
      SELECT
        d.id,
        d.content,
        d.metadata,
        COUNT(*) FILTER (
          WHERE POSITION(t.term IN LOWER(d.content)) > 0
             OR POSITION(t.term IN LOWER(COALESCE(d.metadata->>'source', ''))) > 0
        ) AS matched_terms,
        COALESCE(SUM(
          CASE
            WHEN POSITION(t.term IN LOWER(d.content)) > 0 THEN t.weight
            WHEN POSITION(t.term IN LOWER(COALESCE(d.metadata->>'source', ''))) > 0 THEN t.weight * 0.5
            ELSE 0
          END
        ), 0) + CASE
          WHEN ${exactPhrase} <> '' AND POSITION(${exactPhrase} IN LOWER(d.content)) > 0 THEN 1.5
          ELSE 0
        END AS keyword_score
      FROM document d
      CROSS JOIN unnest(${terms}::text[], ${weights}::double precision[]) AS t(term, weight)
      WHERE COALESCE(d.metadata->>'visibility', 'public') = ANY(${allowedVisibilities}::text[])
      GROUP BY d.id, d.content, d.metadata
    )
    SELECT id, content, metadata, keyword_score, matched_terms
    FROM ranked
    WHERE keyword_score >= ${minKeywordScore}
    ORDER BY keyword_score DESC, matched_terms DESC
    LIMIT ${candidateLimit}
  `

  return rows.map((row) => ({
    id: row.id,
    content: row.content,
    metadata: row.metadata,
    keywordScore: Number(row.keyword_score),
  }))
}

export async function searchDocuments(
  query: string,
  topK: number = 5,
  matchThreshold: number = 0.3, // ค่า similarity ขั้นต่ำสำหรับฝั่ง Semantic
  allowedVisibilities: DocumentVisibility[] = ["public"]
): Promise<SearchResult[]> {
  if (!query || !query.trim() || allowedVisibilities.length === 0) {
    return []
  }

  const limit = Math.max(1, Math.floor(Number(topK) || 5))
  const candidateLimit = Math.max(limit * 3, 20)
  const keywords = extractKeywords(query)
  const totalTermWeight = keywords.reduce((sum, k) => sum + k.weight, 0)

  // รัน Semantic Search และ Keyword Search พร้อมกันเพื่อลด latency รวม
  const [semanticResults, keywordResults] = await Promise.all([
    semanticSearch(query, candidateLimit, matchThreshold, allowedVisibilities),
    keywordSearch(query, keywords, candidateLimit, allowedVisibilities),
  ])

  return fuseWithRRF(semanticResults, keywordResults, {
    topK: limit,
    totalTermWeight,
  })
}
