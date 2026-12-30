import { prisma } from "@/lib/prisma"
import { generateEmbedding } from "@/lib/gemini"
import { splitTextIntoChunks } from "@/lib/text-splitter"
import { withRetry } from "@/lib/error-handler"
import { DocumentVisibility } from "@/lib/rbac"

/**
 * Ingest text content into Vector DB
 * แบ่ง content เป็น chunks → สร้าง embeddings → บันทึกลง pgVector
 */
export async function ingestText(
  content: string,
  options: {
    source?: string
    documentId?: string
    visibility?: DocumentVisibility
  } = {}
): Promise<{ chunksCount: number }> {
  const { source = "unknown", documentId, visibility = "public" } = options

  // 1. แบ่งเป็น chunks
  const chunks = splitTextIntoChunks(content, {
    chunkSize: 300,
    chunkOverlap: 50,
    source,
  })

  console.log(`📦 แบ่งได้ ${chunks.length} chunks จาก "${source}"`)

  // 2. สร้าง Embedding และบันทึกลง Database
  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i]
    console.log(`🔄 Processing chunk ${i + 1}/${chunks.length}...`)

    // สร้าง Embedding ด้วย taskType: RETRIEVAL_DOCUMENT (พร้อม retry logic)
    const embedding = await withRetry(
      () => generateEmbedding(chunk.content, "RETRIEVAL_DOCUMENT"),
      3,
      1500
    )

    // แปลง embedding array เป็น string format ที่ pgVector ต้องการ
    const embeddingStr = `[${embedding.join(",")}]`

    // บันทึกลง Database ด้วย Raw SQL
    await prisma.$executeRaw`
      INSERT INTO document (id, content, metadata, embedding, "createdAt", "updatedAt")
      VALUES (
        ${`doc_${Date.now()}_${i}`},
        ${chunk.content},
        ${JSON.stringify({ ...chunk.metadata, documentId, visibility })}::jsonb,
        ${embeddingStr}::vector,
        NOW(),
        NOW()
      )
    `

    // หน่วงเวลาเพื่อไม่ให้ติด rate limit ของ Gemini Free Tier
    await new Promise((resolve) => setTimeout(resolve, 500))
  }

  console.log(`✅ Ingest "${source}" สำเร็จ (${chunks.length} chunks)`)

  return { chunksCount: chunks.length }
}
