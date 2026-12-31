import { NextRequest, NextResponse } from "next/server"
import crypto from "crypto"
import { generateRAGResponse } from "@/lib/rag-service"
import { handleAIError, withRetry } from "@/lib/error-handler"
import { transcribeAudioWithGemini } from "@/lib/gemini"
import {
  downloadLineAudioContent,
  extractTextGroupQuestion,
  extractVoiceGroupQuestion,
  LineMentionee,
  MAX_LINE_AUDIO_DURATION_MS,
} from "@/lib/line-voice"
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
  sources: Array<{ source: string; similarity: number }>,
  voiceTranscript?: string
) {
  const accessToken = process.env.LINE_CHANNEL_ACCESS_TOKEN
  if (!accessToken) {
    console.error("LINE_CHANNEL_ACCESS_TOKEN is not configured")
    return
  }

  const cleanAnswer =
    formatTextForLine(answer).slice(0, 3500) || "ไม่สามารถสร้างคำตอบได้"
  const cleanTranscript = voiceTranscript?.trim().slice(0, 120)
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
          ...(cleanTranscript
            ? [
                {
                  type: "text" as const,
                  text: `🎙️ "${cleanTranscript}"`,
                  wrap: true,
                  size: "xs" as const,
                  color: "#6b7280",
                },
                {
                  type: "separator" as const,
                  margin: "sm",
                },
              ]
            : []),
          {
            type: "text",
            text: cleanAnswer,
            wrap: true,
            size: "sm",
            margin: cleanTranscript ? "sm" : "none",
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

// สร้างคำตอบด้วย RAG (สิทธิ์ public เท่านั้น) และส่งกลับแบบ Flex Message
async function answerAndReply(
  replyToken: string,
  queryText: string,
  voiceTranscript?: string
) {
  try {
    const response = await generateRAGResponse(queryText, [], 10)

    // ส่งคำตอบกลับแบบ Flex Message พร้อมแหล่งอ้างอิงไม่ซ้ำ (สูงสุด 2 แหล่ง)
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

    await replyFlexMessage(
      replyToken,
      response.answer,
      topSources,
      voiceTranscript
    )
  } catch (error: unknown) {
    console.error("LINE RAG Error:", error)
    const aiError = handleAIError(error)
    await replyMessage(replyToken, aiError.message)
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.text()
    const signature = request.headers.get("x-line-signature") || ""

    // 1. ตรวจสอบ Signature
    if (!verifySignature(body, signature)) {
      console.warn("❌ LINE Webhook Invalid Signature")
      return NextResponse.json({ error: "Invalid signature" }, { status: 401 })
    }

    const data = JSON.parse(body)
    const events = Array.isArray(data.events) ? data.events : []

    // 2. วนลูปประมวลผล Events
    for (const event of events) {
      console.log(
        "📩 LINE Webhook Event:",
        event.type,
        event.source?.type ?? "-",
        event.message?.type ?? "-"
      )

      // ===== Event: Bot เข้ากลุ่ม → บันทึก Group ID อัตโนมัติ =====
      if (event.type === "join" && event.source?.groupId) {
        await registerGroup(event.source.groupId).catch((err) =>
          console.error("Failed to register LINE group on join:", err)
        )
        await replyMessage(
          event.replyToken,
          "สวัสดีครับ! 🤖 ผมพร้อมตอบคำถามแล้ว\n\nพิมพ์ @bot หรือ /bot ตามด้วยคำถาม เช่น:\n@bot สินค้ามีอะไรบ้าง\nหรือส่งข้อความเสียง (ในกลุ่มพูดนำหน้าด้วย 'บอท' หรือ 'ถามบอท')"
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

        // ใน Group / Room: ตอบเมื่อแท็ก @ชื่อบอท หรือขึ้นต้นด้วย keyword (ไทย/อังกฤษ)
        if (isGroup) {
          const mentionees = event.message?.mention?.mentionees as
            | LineMentionee[]
            | undefined
          const { triggered, question } = extractTextGroupQuestion(
            userMessage,
            mentionees
          )
          if (!triggered) {
            console.log(
              `⏭️ Group text ignored (no trigger): "${userMessage.slice(0, 80)}"`
            )
            continue
          }

          console.log(`✅ Group text triggered: "${question}"`)

          if (!question) {
            await replyMessage(
              replyToken,
              "พิมพ์คำถามต่อท้ายคำสั่งได้เลยครับ เช่น /bot ร้านเปิดกี่โมง หรือ @ชื่อบอท ร้านเปิดกี่โมง"
            )
            continue
          }

          queryText = question
        } else if (!queryText) {
          continue
        }

        // 3. สร้างคำตอบด้วย RAG และตอบกลับ
        await answerAndReply(replyToken, queryText)
      } else if (event.type === "message" && event.message?.type === "audio") {
        const messageId: string = event.message.id
        const replyToken: string = event.replyToken
        const isGroup =
          event.source?.type === "group" || event.source?.type === "room"

        // Auto-register: ถ้ามีข้อความเสียงจากกลุ่มที่ยังไม่ได้บันทึก → บันทึกเลย
        if (isGroup && event.source?.groupId) {
          registerGroup(event.source.groupId).catch(() => {})
        }

        // จำกัดความยาวคลิปเสียงไม่เกิน 60 วินาที
        if (
          typeof event.message.duration === "number" &&
          event.message.duration > MAX_LINE_AUDIO_DURATION_MS
        ) {
          if (!isGroup) {
            await replyMessage(
              replyToken,
              "ขออภัยครับ ข้อความเสียงยาวเกิน 60 วินาที กรุณาส่งเสียงสั้นลงหรือพิมพ์คำถามแทนครับ"
            )
          }
          continue
        }

        const accessToken = process.env.LINE_CHANNEL_ACCESS_TOKEN || ""
        let transcript = ""

        try {
          const audio = await downloadLineAudioContent(messageId, accessToken)
          transcript = await withRetry(
            () => transcribeAudioWithGemini(audio.buffer, audio.mimeType),
            2,
            1000
          )
        } catch (error: unknown) {
          console.error("LINE Audio Transcription Error:", error)
          // ในกลุ่มไม่ส่งข้อความ error เพื่อไม่ให้รบกวนคนคุยกันเอง
          if (!isGroup) {
            const aiError = handleAIError(error)
            await replyMessage(replyToken, aiError.message)
          }
          continue
        }

        if (!transcript) {
          if (!isGroup) {
            await replyMessage(
              replyToken,
              "ขออภัยครับ ไม่ได้ยินเสียงพูดในข้อความเสียง กรุณาลองพูดใหม่อีกครั้งหรือพิมพ์คำถามได้เลยครับ"
            )
          }
          continue
        }

        console.log(
          `🎙️ LINE Audio Transcript (${isGroup ? "group" : "1-on-1"}): "${transcript}"`
        )

        if (isGroup) {
          const { triggered, question } = extractVoiceGroupQuestion(transcript)
          if (!triggered) {
            console.log(
              `⏭️ Group audio ignored (no trigger): "${transcript.slice(0, 80)}"`
            )
            continue
          }

          console.log(`✅ Group audio triggered: "${question}"`)

          if (!question) {
            await replyMessage(
              replyToken,
              "พูดคำถามต่อท้ายคำเรียกได้เลยครับ เช่น 'บอท ร้านเปิดกี่โมง' หรือ 'ถามบอท สินค้ามีอะไรบ้าง'"
            )
            continue
          }

          await answerAndReply(replyToken, question, question)
        } else {
          await answerAndReply(replyToken, transcript, transcript)
        }
      }
    }

    return NextResponse.json({ status: "ok" })
  } catch (error: unknown) {
    console.error("LINE Webhook Error:", error)
    return NextResponse.json({ error: "Internal error" }, { status: 500 })
  }
}
