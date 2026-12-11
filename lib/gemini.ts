import { GoogleGenAI } from "@google/genai"

export const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
})

export type EmbeddingTaskType = "RETRIEVAL_DOCUMENT" | "RETRIEVAL_QUERY"

export const EMBEDDING_DIMENSIONS =
  Number(process.env.GEMINI_EMBEDDING_DIMENSIONS) || 1536

// L2-normalize เพื่อให้ Cosine Similarity แม่นยำเมื่อลดมิติจาก 3072 เหลือ 1536
function normalizeVector(values: number[]): number[] {
  const norm = Math.sqrt(values.reduce((sum, v) => sum + v * v, 0))
  return norm === 0 ? values : values.map((v) => v / norm)
}

// ฟังก์ชันสร้าง Embedding จากข้อความด้วย Gemini
export async function generateEmbedding(
  text: string,
  taskType: EmbeddingTaskType = "RETRIEVAL_DOCUMENT"
): Promise<number[]> {
  const response = await ai.models.embedContent({
    model: process.env.GEMINI_EMBEDDING_MODEL || "gemini-embedding-001",
    contents: text,
    config: {
      taskType,
      outputDimensionality: EMBEDDING_DIMENSIONS,
    },
  })

  const values = response.embeddings?.[0]?.values
  if (!values) {
    throw new Error("Failed to generate embedding from Gemini")
  }

  return EMBEDDING_DIMENSIONS < 3072 ? normalizeVector(values) : values
}

// ฟังก์ชันถอดข้อความจาก PDF แบบรูปภาพ/สแกน ด้วย Gemini Multimodal OCR
export async function extractTextWithGeminiOCR(
  dataBuffer: Buffer,
  mimeType: string = "application/pdf"
): Promise<string> {
  const response = await ai.models.generateContent({
    model: process.env.GEMINI_OCR_MODEL || "gemini-3.5-flash-lite",
    contents: [
      {
        inlineData: {
          mimeType,
          data: dataBuffer.toString("base64"),
        },
      },
      "ถอดข้อความทั้งหมดจากเอกสารนี้อย่างครบถ้วนและถูกต้องตามต้นฉบับ รักษาโครงสร้างหัวข้อ รายการ และตารางในรูปแบบ Markdown ห้ามสรุปหรือตัดทอนเนื้อหา",
    ],
  })

  return (response.text ?? "").trim()
}
