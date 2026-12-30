import { ai } from "@/lib/gemini"
import { ChatMessage, SYSTEM_PROMPT } from "@/lib/rag-service"
import { searchDocuments } from "@/lib/vector-search"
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

// Simple in-memory rate limit: max 20 requests per IP per minute
const rateLimitMap = new Map<string, { count: number; resetAt: number }>()

function checkRateLimit(ip: string): boolean {
  const now = Date.now()
  const entry = rateLimitMap.get(ip)
  if (!entry || now > entry.resetAt) {
    rateLimitMap.set(ip, { count: 1, resetAt: now + 60_000 })
    return true
  }
  if (entry.count >= 20) return false
  entry.count++
  return true
}

export async function POST(request: NextRequest) {
  try {
    // Rate limit (ป้องกัน abuse จาก public)
    const ip =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
      request.headers.get("x-real-ip") ??
      "unknown"
    if (!checkRateLimit(ip)) {
      return NextResponse.json(
        { error: "ส่งข้อความถี่เกินไป กรุณารอสักครู่แล้วลองใหม่", code: "RATE_LIMIT" },
        { status: 429 }
      )
    }

    // 1. ตรวจสอบ Authentication (optional — ถ้า login จะบันทึก history, ถ้าไม่ login ก็ตอบได้เลย)
    const session = await auth.api
      .getSession({
        headers: await headers(),
      })
      .catch(() => null)

    const { message, sessionId, history: clientHistory = [] } = await request.json()

    if (!message || typeof message !== "string" || !message.trim()) {
      return NextResponse.json(
        { error: "Missing or invalid 'message' parameter" },
        { status: 400 }
      )
    }

    const trimmedMessage = message.trim()

    // 2. ดึง Chat History จาก Database (ถ้ามี sessionId)
    let history: ChatMessage[] = Array.isArray(clientHistory)
      ? (clientHistory as ChatMessage[])
      : []

    if (sessionId) {
      if (!session) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
      }
      if (!canAccessFullChat(session.user.role)) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 })
      }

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
        take: 20,
      })

      history = previousMessages.reverse().map((msg) => ({
        role: msg.role as "user" | "assistant",
        content: msg.content,
      }))
    }

    // 3. ค้นหาเอกสารที่เกี่ยวข้องตามสิทธิ์ visibility (พร้อม Retry Logic)
    const allowedVisibilities: DocumentVisibility[] =
      session && canAccessInternalDocs(session.user.role)
        ? ["public", "internal"]
        : ["public"]

    const searchResults = await withRetry(
      () => searchDocuments(trimmedMessage, 10, 0.3, allowedVisibilities),
      3,
      1000
    )
    const context = searchResults
      .map(
        (doc, i) =>
          `[เอกสาร ${i + 1}] (แหล่งที่มา: ${doc.metadata?.source || "N/A"}, ความเกี่ยวข้อง: ${Math.round(Number(doc.similarity) * 100)}%)\n${doc.content}`
      )
      .join("\n\n---\n\n")

    // 4. เตรียม Contents สำหรับ Gemini
    const historyContents = history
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
            text: `<context>\n${context}\n</context>\n\nคำถาม: ${trimmedMessage}`,
          },
        ],
      },
    ]

    // 5. สร้าง Streaming Response ด้วย Gemini (พร้อม Retry Logic)
    const stream = await withRetry(
      () =>
        ai.models.generateContentStream({
          model: process.env.GEMINI_CHAT_MODEL || "gemini-3.5-flash-lite",
          contents,
          config: {
            systemInstruction: SYSTEM_PROMPT,
            temperature: 0.3,
            maxOutputTokens: 1000,
          },
        }),
      3,
      1000
    )

    // 6. ส่งผลลัพธ์แบบ Stream และเก็บคำตอบทั้งหมดพร้อมกัน
    const encoder = new TextEncoder()
    let fullAnswer = ""

    const readableStream = new ReadableStream({
      async start(controller) {
        try {
          for await (const chunk of stream) {
            const content = chunk.text || ""
            if (content) {
              fullAnswer += content
              controller.enqueue(
                encoder.encode(`data: ${JSON.stringify({ content })}\n\n`)
              )
            }
          }

          // 7. บันทึก Messages ลง Database เฉพาะเมื่อ login แล้วมี sessionId
          if (session && sessionId && fullAnswer) {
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
                  content: fullAnswer,
                  sources: searchResults.map((s) => ({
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

          controller.enqueue(encoder.encode("data: [DONE]\n\n"))
        } catch (error) {
          const aiError = handleAIError(error)
          console.error("Chat Stream Error:", aiError, error)
          controller.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({ error: aiError.message, code: aiError.code })}\n\n`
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
    const aiError = handleAIError(error)
    console.error("Chat Stream API Error:", aiError, error)
    return NextResponse.json(
      { error: aiError.message, code: aiError.code },
      { status: aiError.statusCode }
    )
  }
}
