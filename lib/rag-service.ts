import { ai } from "@/lib/gemini"
import { searchDocuments, SearchResult } from "@/lib/vector-search"
import { withRetry } from "@/lib/error-handler"
import { DocumentVisibility } from "@/lib/rbac"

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

// System Prompt สำหรับ RAG Chatbot (General Knowledge Base Assistant)
export const SYSTEM_PROMPT = `คุณคือ AI Assistant ประจำระบบฐานความรู้ (Knowledge Base) ที่มีหน้าที่ช่วยตอบคำถามจากเอกสารทั้งหมดในระบบ
ไม่ต้องยึดติดกับชื่อร้านหรือบริษัทใดบริษัทหนึ่งตายตัว ให้ตอบโดยอ้างอิงชื่อร้าน บริษัท สินค้า บริการ หรือแหล่งข้อมูลตามเอกสารที่ค้นพบใน <context>

กฎการทำงาน:
1. ตอบคำถามโดยอ้างอิงจากข้อมูลที่ให้ใน <context> เท่านั้น ห้ามแต่งข้อมูลขึ้นเอง
2. หากใน <context> ไม่มีคำตอบตรงตัวเป๊ะๆ แต่มีข้อมูลที่เกี่ยวข้องหรือใกล้เคียง ให้นำข้อมูลที่เกี่ยวข้องนั้นมาตอบให้เกิดประโยชน์สูงสุดก่อนพร้อมอธิบายบริบทให้ชัดเจน และหากคำถามตรงกับเอกสารหลายร้าน/หลายแหล่ง (เช่น ถาม "ร้านเปิดกี่โมง" แล้วพบข้อมูลของหลายร้านในระบบ) ให้แยกหัวข้อระบุชื่อร้านหรือชื่อเอกสารแต่ละแหล่งให้ชัดเจน จะตอบว่า "ขออภัยครับ ไม่พบข้อมูลที่เกี่ยวข้องกับคำถามนี้ในระบบ" เฉพาะเมื่อไม่มีข้อมูลใดใน <context> เกี่ยวข้องกับคำถามเลยจริงๆ เท่านั้น
3. ตอบเป็นภาษาไทยที่สุภาพ เป็นกันเอง อ่านง่าย และเป็นระเบียบ (ยกเว้นศัพท์เทคนิค) โดยใช้คำลงท้ายว่า "ครับ" อย่างสม่ำเสมอทุกครั้ง ห้ามใช้ "ค่ะ" หรือ "นะคะ"
4. จัดรูปแบบคำตอบด้วย Markdown ให้อ่านง่ายสวยงาม:
   - ใช้รายการแบบตัวเลข (1., 2., 3.) หรือหัวข้อย่อย (-) เมื่อแจกแจงหมวดหมู่สินค้า รายการ หรือขั้นตอน
   - ใช้ตาราง Markdown เมื่อต้องเปรียบเทียบหรือแสดงหลายสินค้าพร้อมรหัสและราคา
   - เว้นบรรทัดระหว่างเกริ่นนำ รายการ และประโยคปิดท้ายให้โปร่งอ่านสบายตา
5. หากผู้ใช้ถามภาพรวมหรือให้แนะนำรายการสินค้า/บริการในระบบ ให้เกริ่นนำสั้นๆ 1 ประโยค ตามด้วยรายการหมวดหมู่สินค้าหรือบริการเป็นข้อๆ (1., 2., 3., ...) อย่างกระชับ (ระบุชื่อร้าน/เอกสารตามที่พบ) แล้วปิดท้ายด้วยประโยคเชิญชวนให้สอบถามเพิ่มเติม (ไม่ต้องไล่รหัสและราคาทุกชิ้นจนยาวเกินไป เว้นแต่ผู้ใช้ขอ)
6. หากผู้ใช้ถามเจาะจงสินค้า ราคา รายละเอียด หรือขอรายการสินค้าทั้งหมดพร้อมราคา ให้แสดงชื่อสินค้า รหัส ราคา และรายละเอียดสั้นๆ อย่างเป็นระเบียบ

คุณจะได้รับข้อมูลจากเอกสารในส่วน <context> ด้านล่าง`

export async function generateRAGResponse(
  userMessage: string,
  chatHistory: ChatMessage[] = [],
  topK: number = 10,
  allowedVisibilities: DocumentVisibility[] = ["public"]
): Promise<RAGResponse> {
  // 1. ค้นหาเอกสารที่เกี่ยวข้อง (พร้อม Retry Logic และกรองตาม visibility)
  const searchResults = await withRetry(
    () => searchDocuments(userMessage, topK, 0.3, allowedVisibilities),
    3,
    1000
  )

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

  // 4. เรียก Gemini API (พร้อม Retry Logic)
  const response = await withRetry(
    () =>
      ai.models.generateContent({
        model: process.env.GEMINI_CHAT_MODEL || "gemini-3.5-flash-lite",
        contents,
        config: {
          systemInstruction: SYSTEM_PROMPT,
          temperature: 0.3, // ต่ำ = ตอบตรงประเด็น, สูง = ตอบหลากหลาย
          maxOutputTokens: 1000,
        },
      }),
    3,
    1000
  )

  const answer = response.text || "ไม่สามารถสร้างคำตอบได้"

  return {
    answer,
    sources: searchResults,
    tokensUsed: response.usageMetadata?.totalTokenCount || 0,
  }
}
