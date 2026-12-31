import { GoogleGenAI } from "@google/genai"
import { normalizeAudioMimeType } from "@/lib/line-voice"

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

// ฟังก์ชันถอดเสียงพูดเป็นข้อความด้วย Gemini Multimodal Audio (สำหรับ LINE Voice Message)
export async function transcribeAudioWithGemini(
  audioBuffer: Buffer,
  mimeType: string = "audio/m4a"
): Promise<string> {
  const response = await ai.models.generateContent({
    model:
      process.env.GEMINI_AUDIO_MODEL ||
      process.env.GEMINI_CHAT_MODEL ||
      "gemini-3.5-flash-lite",
    contents: [
      {
        inlineData: {
          mimeType: normalizeAudioMimeType(mimeType),
          data: audioBuffer.toString("base64"),
        },
      },
      "ถอดเสียงพูดจากไฟล์เสียงนี้เป็นข้อความภาษาไทยและภาษาอังกฤษให้ถูกต้องตามที่ผู้พูดพูดจริง รักษาคำเรียกนำหน้า (เช่น บอท, ถามบอท) รหัสสินค้า ตัวเลข และชื่อเฉพาะให้ครบถ้วน ตอบกลับเฉพาะข้อความที่ถอดเสียงได้เท่านั้น ห้ามตอบคำถาม ห้ามสรุป และห้ามเพิ่มคำอธิบาย หากไม่มีเสียงพูดหรือฟังไม่ออกให้ตอบว่า [NO_SPEECH]",
    ],
    config: {
      temperature: 0,
      maxOutputTokens: 500,
    },
  })

  const transcript = (response.text ?? "").trim()
  if (!transcript || /^\[?NO_SPEECH\]?$/i.test(transcript)) {
    return ""
  }

  return transcript
}
