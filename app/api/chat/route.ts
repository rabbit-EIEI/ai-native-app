import { generateRAGResponse, ChatMessage } from "@/lib/rag-service"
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
    //   return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    // }

    // 2. อ่านข้อมูลจาก request
    const { message, history = [] } = await request.json()

    if (!message || typeof message !== "string" || !message.trim()) {
      return NextResponse.json(
        { error: "Missing or invalid 'message' parameter" },
        { status: 400 }
      )
    }

    // 3. สร้างคำตอบด้วย RAG
    const response = await generateRAGResponse(
      message.trim(),
      Array.isArray(history) ? (history as ChatMessage[]) : [],
      5 // topK
    )

    // 4. ส่งผลลัพธ์กลับ
    return NextResponse.json({
      answer: response.answer,
      sources: response.sources.map((s) => ({
        content: s.content.substring(0, 200) + "...",
        source: s.metadata?.source,
        similarity: Math.round(Number(s.similarity) * 100) / 100,
      })),
      tokensUsed: response.tokensUsed,
    })
  } catch (error: unknown) {
    console.error("Chat API Error:", error)
    const message =
      error instanceof Error ? error.message : "Internal server error"
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
