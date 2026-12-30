import { generateRAGResponse, ChatMessage } from "@/lib/rag-service"
import { handleAIError, withRetry } from "@/lib/error-handler"
import {
  canAccessFullChat,
  canAccessInternalDocs,
  DocumentVisibility,
} from "@/lib/rbac"
import { prisma } from "@/lib/prisma"
import { auth } from "@/lib/auth"
import { headers } from "next/headers"
import { NextRequest, NextResponse } from "next/server"

export async function POST(request: NextRequest) {
  try {
    const session = await auth.api.getSession({
      headers: await headers(),
    })

    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    if (!canAccessFullChat(session.user.role)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 })
    }

    const { message, sessionId, history: clientHistory = [] } = await request.json()

    if (!message || typeof message !== "string" || !message.trim()) {
      return NextResponse.json(
        { error: "Missing or invalid 'message' parameter" },
        { status: 400 }
      )
    }

    const trimmedMessage = message.trim()

    // 1. ดึง Chat History จาก Database (ถ้ามี sessionId)
    let history: ChatMessage[] = Array.isArray(clientHistory)
      ? (clientHistory as ChatMessage[])
      : []

    if (sessionId) {
      const chatSession = await prisma.chatSession.findFirst({
        where: { id: sessionId, userId: session.user.id },
      })

      if (!chatSession) {
        return NextResponse.json(
          { error: "Chat session not found" },
          { status: 404 }
        )
      }

      const previousMessages = await prisma.chatMessage.findMany({
        where: { sessionId },
        orderBy: { createdAt: "desc" },
        take: 20, // จำกัด 20 messages ล่าสุด
      })

      history = previousMessages.reverse().map((msg) => ({
        role: msg.role as "user" | "assistant",
        content: msg.content,
      }))
    }

    // 2. สร้างคำตอบด้วย RAG ตามสิทธิ์ visibility (พร้อม Retry Logic)
    const allowedVisibilities: DocumentVisibility[] = canAccessInternalDocs(
      session.user.role
    )
      ? ["public", "internal"]
      : ["public"]

    const response = await withRetry(
      () =>
        generateRAGResponse(trimmedMessage, history, 10, allowedVisibilities),
      3,
      1000
    )

    // 3. บันทึก Messages ลง Database
    if (sessionId) {
      await prisma.chatMessage.createMany({
        data: [
          {
            sessionId,
            role: "user",
            content: trimmedMessage,
          },
          {
            sessionId,
            role: "assistant",
            content: response.answer,
            sources: response.sources.map((s) => ({
              source: String(s.metadata?.source ?? "N/A"),
              similarity: Number(s.similarity),
            })),
          },
        ],
      })

      await prisma.chatSession.update({
        where: { id: sessionId },
        data: { updatedAt: new Date() },
      })
    }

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
    const aiError = handleAIError(error)
    console.error("Chat API Error:", aiError, error)
    return NextResponse.json(
      { error: aiError.message, code: aiError.code },
      { status: aiError.statusCode }
    )
  }
}
