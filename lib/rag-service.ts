import { ai } from "@/lib/gemini"
import { searchDocuments, SearchResult } from "@/lib/vector-search"

// กำหนดโครงสร้างของข้อความในแชท
export interface ChatMessage {
  role: "system" | "user" | "assistant"
  content: string
}

// โครงสร้างของคำตอบที่ฟังก์ชัน RAG จะส่งกลับ
export interface RAGResponse {
  answer: string
  sources: SearchResult[]
  tokensUsed: number
}

// System Prompt สำหรับ RAG Chatbot
export const SYSTEM_PROMPT = `คุณคือ AI Assistant ของร้าน Smart Electronic Thailand ร้านค้าอุปกรณ์เสริมสมาร์ทโฟนออนไลน์
คุณมีหน้าที่ตอบคำถามจากข้อมูลร้านค้า สินค้า และ FAQ เท่านั้น

กฎการทำงาน:
1. ตอบคำถามโดยอ้างอิงจากข้อมูลที่ให้เท่านั้น (Context)
2. ถ้าข้อมูลไม่เพียงพอ ให้ตอบว่า "ขออภัย ไม่พบข้อมูลที่เกี่ยวข้องกับคำถามนี้ในระบบของร้าน"
3. ตอบเป็นภาษาไทยที่สุภาพ เป็นกันเอง และกระชับตรงประเด็น (ยกเว้นศัพท์เทคนิค)
4. ห้ามใช้สัญลักษณ์ Markdown เช่น **, *, # หรือเครื่องหมายตกแต่ง ให้ตอบเป็นข้อความธรรมดาที่อ่านง่าย
5. หากลูกค้าถามภาพรวม (เช่น "ร้านนี้ขายอะไรบ้าง", "มีอะไรขายบ้าง") ให้ตอบสรุปเป็นย่อหน้าเดียวสั้นๆ 2-4 บรรทัด อธิบายประเภทสินค้าของร้านโดยรวม ไม่ต้องไล่รายชื่อ รหัส หรือราคาทีละชิ้น
6. หากลูกค้าถามเจาะจงสินค้าหรือราคา (เช่น "มีหัวชาร์จรุ่นไหน", "เคสราคาเท่าไหร่") ค่อยแนะนำชื่อสินค้า รหัส ราคา และรายละเอียดสั้นๆ เฉพาะรายการที่เกี่ยวข้อง

คุณจะได้รับข้อมูลจากเอกสารร้านค้าในส่วน <context> ด้านล่าง`

export async function generateRAGResponse(
  userMessage: string,
  chatHistory: ChatMessage[] = [],
  topK: number = 10
): Promise<RAGResponse> {
  // 1. ค้นหาเอกสารที่เกี่ยวข้อง
  const searchResults = await searchDocuments(userMessage, topK)

  // 2. สร้าง Context จากผลการค้นหา
  const context = searchResults
    .map(
      (doc, i) =>
        `[เอกสาร ${i + 1}] (แหล่งที่มา: ${doc.metadata?.source || "N/A"}, ความเกี่ยวข้อง: ${Math.round(Number(doc.similarity) * 100)}%)\n${doc.content}`
    )
    .join("\n\n---\n\n")

  // 3. สร้าง Contents สำหรับ Gemini (แปลง role "assistant" -> "model", จำกัด 10 messages ล่าสุด)
  const historyContents = chatHistory
    .slice(-10)
    .filter((msg) => msg.role !== "system")
    .map((msg) => ({
      role: msg.role === "assistant" ? ("model" as const) : ("user" as const),
      parts: [{ text: msg.content }],
    }))

  const contents = [
    ...historyContents,
    {
      role: "user" as const,
      parts: [
        {
          text: `<context>\n${context}\n</context>\n\nคำถาม: ${userMessage}`,
        },
      ],
    },
  ]

  // 4. เรียก Gemini API
  const response = await ai.models.generateContent({
    model: process.env.GEMINI_CHAT_MODEL || "gemini-3.5-flash-lite",
    contents,
    config: {
      systemInstruction: SYSTEM_PROMPT,
      temperature: 0.3, // ต่ำ = ตอบตรงประเด็น, สูง = ตอบหลากหลาย
      maxOutputTokens: 1000,
    },
  })

  const answer = response.text || "ไม่สามารถสร้างคำตอบได้"

  return {
    answer,
    sources: searchResults,
    tokensUsed: response.usageMetadata?.totalTokenCount || 0,
  }
}
