import { ai } from "@/lib/gemini"
import { ChatMessage, SYSTEM_PROMPT } from "@/lib/rag-service"
import { searchDocuments } from "@/lib/vector-search"
// import { auth } from "@/lib/auth"
// import { headers } from "next/headers"
import { NextRequest, NextResponse } from "next/server"

export async function POST(request: NextRequest) {
  try {
    // 1. ตรวจสอบ Authentication (ถ้าต้องการ)
    // const session = await auth.api.getSession({
    //   headers: await headers(),
    // })

    // if (!session) {
    //   return new Response("Unauthorized", { status: 401 })
    // }

    const { message, history = [] } = await request.json()

    if (!message || typeof message !== "string" || !message.trim()) {
      return NextResponse.json(
        { error: "Missing or invalid 'message' parameter" },
        { status: 400 }
      )
    }

    // 2. ค้นหาเอกสารที่เกี่ยวข้อง
    const searchResults = await searchDocuments(message.trim(), 5)
    const context = searchResults
      .map(
        (doc, i) =>
          `[เอกสาร ${i + 1}] (แหล่งที่มา: ${doc.metadata?.source || "N/A"}, ความเกี่ยวข้อง: ${Math.round(Number(doc.similarity) * 100)}%)\n${doc.content}`
      )
      .join("\n\n---\n\n")

    // 3. เตรียม Contents สำหรับ Gemini (แปลง role "assistant" -> "model", จำกัด 10 messages ล่าสุด)
    const safeHistory: ChatMessage[] = Array.isArray(history) ? history : []
    const historyContents = safeHistory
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
            text: `<context>\n${context}\n</context>\n\nคำถาม: ${message.trim()}`,
          },
        ],
      },
    ]

    // 4. สร้าง Streaming Response ด้วย Gemini
    const stream = await ai.models.generateContentStream({
      model: process.env.GEMINI_CHAT_MODEL || "gemini-3.5-flash-lite",
      contents,
      config: {
        systemInstruction: SYSTEM_PROMPT,
        temperature: 0.3,
        maxOutputTokens: 1000,
      },
    })

    // 5. ส่งผลลัพธ์แบบ SSE Stream
    const encoder = new TextEncoder()
    const readableStream = new ReadableStream({
      async start(controller) {
        try {
          for await (const chunk of stream) {
            const content = chunk.text || ""
            if (content) {
              controller.enqueue(
                encoder.encode(`data: ${JSON.stringify({ content })}\n\n`)
              )
            }
          }
          controller.enqueue(encoder.encode("data: [DONE]\n\n"))
        } catch (error) {
          console.error("Chat Stream Error:", error)
          const errorMessage =
            error instanceof Error ? error.message : "Streaming error"
          controller.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({ error: errorMessage })}\n\n`
            )
          )
        } finally {
          controller.close()
        }
      },
    })

    return new Response(readableStream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
      },
    })
  } catch (error: unknown) {
    console.error("Chat Stream API Error:", error)
    const message =
      error instanceof Error ? error.message : "Internal server error"
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
