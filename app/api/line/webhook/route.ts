import { NextRequest, NextResponse } from "next/server"
import crypto from "crypto"
import { generateRAGResponse } from "@/lib/rag-service"
import { handleAIError } from "@/lib/error-handler"
import { prisma } from "@/lib/prisma"

// ดึงชื่อกลุ่มจาก LINE API
async function getGroupName(groupId: string): Promise<string | null> {
  const accessToken = process.env.LINE_CHANNEL_ACCESS_TOKEN
  if (!accessToken) return null

  try {
    const res = await fetch(
      `https://api.line.me/v2/bot/group/${groupId}/summary`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    )
    if (res.ok) {
      const data = await res.json()
      return data.groupName || null
    }
    return null
  } catch {
    return null
  }
}

// บันทึก Group ID ลง Database เมื่อ Bot ถูกเชิญเข้ากลุ่ม
async function registerGroup(groupId: string) {
  const groupName = await getGroupName(groupId)
  await prisma.lineGroup.upsert({
    where: { groupId },
    update: { active: true, ...(groupName ? { groupName } : {}) },
    create: { groupId, groupName, active: true },
  })
  console.log(`✅ บันทึกกลุ่ม LINE: ${groupName || groupId}`)
}

// ปิดการแจ้งเตือนกลุ่มเมื่อ Bot ถูกเตะออก
async function unregisterGroup(groupId: string) {
  await prisma.lineGroup
    .update({
      where: { groupId },
      data: { active: false },
    })
    .catch(() => {}) // ถ้ายังไม่มี record ก็ข้ามไป
  console.log(`🚫 Bot ออกจากกลุ่ม: ${groupId}`)
}

// Keyword สำหรับเรียก Bot ใน Group / Room
const TRIGGER_KEYWORDS = ["/bot", "!ask", "/ถาม", "@bot"]

// แยกคำถามจากข้อความใน Group / Room เมื่อขึ้นต้นด้วย keyword
function extractGroupQuestion(text: string): {
  triggered: boolean
  question: string
} {
  const trimmed = text.trim()
  const lower = trimmed.toLowerCase()
  const matched = TRIGGER_KEYWORDS.find((keyword) =>
    lower.startsWith(keyword.toLowerCase())
  )

  if (!matched) {
    return { triggered: false, question: "" }
  }

  return {
    triggered: true,
    question: trimmed.slice(matched.length).trim(),
  }
}

// ตรวจสอบ Signature จาก LINE (HMAC-SHA256)
function verifySignature(body: string, signature: string): boolean {
  const channelSecret = process.env.LINE_CHANNEL_SECRET
  if (!channelSecret || !signature) {
    return false
  }

  const hash = crypto
    .createHmac("SHA256", channelSecret)
    .update(body)
    .digest("base64")

  const hashBuf = Buffer.from(hash)
  const sigBuf = Buffer.from(signature)
  if (hashBuf.length !== sigBuf.length) {
    return false
  }

  return crypto.timingSafeEqual(hashBuf, sigBuf)
}

// ส่งข้อความตอบกลับไปยัง LINE (แบบ text ธรรมดา สำหรับ error / คำแนะนำ)
async function replyMessage(replyToken: string, text: string) {
  const accessToken = process.env.LINE_CHANNEL_ACCESS_TOKEN
  if (!accessToken) {
    console.error("LINE_CHANNEL_ACCESS_TOKEN is not configured")
    return
  }

  const res = await fetch("https://api.line.me/v2/bot/message/reply", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({
      replyToken,
      messages: [
        {
          type: "text",
          text: text.slice(0, 5000),
        },
      ],
    }),
  })

  if (!res.ok) {
    const errBody = await res.text().catch(() => "")
    console.error(`LINE Reply API Error (${res.status}):`, errBody)
  }
}

// ลบสัญลักษณ์ Markdown ที่ LINE Flex Message ไม่รองรับ
function formatTextForLine(text: string): string {
  return text
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/__(.*?)__/g, "$1")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .trim()
}

// ส่ง Flex Message ตอบกลับไปยัง LINE
async function replyFlexMessage(
  replyToken: string,
  answer: string,
  sources: Array<{ source: string; similarity: number }>
) {
  const accessToken = process.env.LINE_CHANNEL_ACCESS_TOKEN
  if (!accessToken) {
    console.error("LINE_CHANNEL_ACCESS_TOKEN is not configured")
    return
  }

  const cleanAnswer =
    formatTextForLine(answer).slice(0, 3500) || "ไม่สามารถสร้างคำตอบได้"
  const altText =
    cleanAnswer.replace(/\s+/g, " ").trim().slice(0, 100) || "AI Assistant"

  const flexMessage = {
    type: "flex",
    altText,
    contents: {
      type: "bubble",
      header: {
        type: "box",
        layout: "vertical",
        contents: [
          {
            type: "text",
            text: "🤖 AI Assistant",
            weight: "bold",
            size: "lg",
            color: "#1a56db",
          },
        ],
      },
      body: {
        type: "box",
        layout: "vertical",
        contents: [
          {
            type: "text",
            text: cleanAnswer,
            wrap: true,
            size: "sm",
          },
          // ...(sources.length > 0
          //   ? [
          //       {
          //         type: "separator" as const,
          //         margin: "md",
          //       },
          //       {
          //         type: "text" as const,
          //         text: "📎 แหล่งอ้างอิง",
          //         size: "xs" as const,
          //         color: "#999999",
          //         margin: "md",
          //       },
          //       ...sources.slice(0, 2).map((s) => ({
          //         type: "text" as const,
          //         text: `• ${s.source} (${Math.round(s.similarity * 100)}%)`,
          //         wrap: true,
          //         size: "xs" as const,
          //         color: "#999999",
          //       })),
          //     ]
          //   : []),
        ],
      },
    },
  }

  const res = await fetch("https://api.line.me/v2/bot/message/reply", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({
      replyToken,
      messages: [flexMessage],
    }),
  })

  if (!res.ok) {
    const errBody = await res.text().catch(() => "")
    console.error(`LINE Flex Reply API Error (${res.status}):`, errBody)
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.text()
    const signature = request.headers.get("x-line-signature") || ""

    // 1. ตรวจสอบ Signature
    if (!verifySignature(body, signature)) {
      return NextResponse.json({ error: "Invalid signature" }, { status: 401 })
    }

    const data = JSON.parse(body)
    const events = Array.isArray(data.events) ? data.events : []

    // 2. วนลูปประมวลผล Events
    for (const event of events) {
      // ===== Event: Bot เข้ากลุ่ม → บันทึก Group ID อัตโนมัติ =====
      if (event.type === "join" && event.source?.groupId) {
        await registerGroup(event.source.groupId).catch((err) =>
          console.error("Failed to register LINE group on join:", err)
        )
        await replyMessage(
          event.replyToken,
          "สวัสดีครับ! 🤖 ผมพร้อมตอบคำถามแล้ว\n\nพิมพ์ @bot หรือ /bot ตามด้วยคำถาม เช่น:\n@bot สินค้ามีอะไรบ้าง"
        )
        continue
      }

      // ===== Event: Bot ถูกเตะออก → ปิดการแจ้งเตือน =====
      if (event.type === "leave" && event.source?.groupId) {
        await unregisterGroup(event.source.groupId).catch((err) =>
          console.error("Failed to unregister LINE group on leave:", err)
        )
        continue
      }

      // ตรวจสอบและแสดง Group ID ใน Terminal
      if (event.source?.groupId) {
        console.log("🎯 พบ Group ID:", event.source.groupId)
      }

      if (event.type === "message" && event.message?.type === "text") {
        const userMessage: string = event.message.text
        const replyToken: string = event.replyToken
        const isGroup =
          event.source?.type === "group" || event.source?.type === "room"

        // Auto-register: ถ้ามีข้อความจากกลุ่มที่ยังไม่ได้บันทึก → บันทึกเลย
        if (isGroup && event.source?.groupId) {
          registerGroup(event.source.groupId).catch(() => {})
        }

        let queryText = userMessage.trim()

        // ใน Group / Room: ตอบเฉพาะข้อความที่ขึ้นต้นด้วย keyword
        if (isGroup) {
          const { triggered, question } = extractGroupQuestion(userMessage)
          if (!triggered) continue

          if (!question) {
            await replyMessage(
              replyToken,
              "พิมพ์คำถามต่อท้ายคำสั่งได้เลยครับ เช่น /bot ร้านเปิดกี่โมง"
            )
            continue
          }

          queryText = question
        } else if (!queryText) {
          continue
        }

        // 3. สร้างคำตอบด้วย RAG
        try {
          const response = await generateRAGResponse(queryText, [], 10)

          // 4. ส่งคำตอบกลับแบบ Flex Message พร้อมแหล่งอ้างอิงไม่ซ้ำ (สูงสุด 2 แหล่ง)
          const sourceMap = new Map<string, number>()
          for (const item of response.sources) {
            const sourceName = String(item.metadata?.source || "N/A")
            if (sourceName === "N/A") continue
            const sim = Number(item.similarity ?? 0)
            const prev = sourceMap.get(sourceName)
            if (prev === undefined || sim > prev) {
              sourceMap.set(sourceName, sim)
            }
          }

          const topSources = Array.from(sourceMap.entries())
            .sort((a, b) => b[1] - a[1])
            .slice(0, 2)
            .map(([source, similarity]) => ({ source, similarity }))

          await replyFlexMessage(replyToken, response.answer, topSources)
        } catch (error: unknown) {
          console.error("LINE RAG Error:", error)
          const aiError = handleAIError(error)
          await replyMessage(replyToken, aiError.message)
        }
      }
    }

    return NextResponse.json({ status: "ok" })
  } catch (error: unknown) {
    console.error("LINE Webhook Error:", error)
    return NextResponse.json({ error: "Internal error" }, { status: 500 })
  }
}
