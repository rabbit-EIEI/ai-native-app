import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { pushMessageToGroup } from "@/lib/line-push"
import { auth } from "@/lib/auth"
import { headers } from "next/headers"

const interestLabels: Record<string, string> = {
  "ai-chatbot": "AI Chatbot สำหรับองค์กร",
  "web-development": "พัฒนาเว็บไซต์",
  consulting: "ที่ปรึกษา IT",
  training: "อบรมบุคลากร",
}

// POST — สร้าง Lead ใหม่จากฟอร์มบนเว็บไซต์ (Public)
export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null)
    const name = typeof body?.name === "string" ? body.name.trim() : ""
    const email = typeof body?.email === "string" ? body.email.trim() : ""
    const phone =
      typeof body?.phone === "string" && body.phone.trim()
        ? body.phone.trim()
        : null
    const company =
      typeof body?.company === "string" && body.company.trim()
        ? body.company.trim()
        : null
    const interest =
      typeof body?.interest === "string" && body.interest.trim()
        ? body.interest.trim()
        : null

    if (!name || !email) {
      return NextResponse.json(
        { error: "กรุณากรอกชื่อและอีเมล" },
        { status: 400 }
      )
    }

    // 1. บันทึก Lead ลง PostgreSQL ผ่าน Prisma
    const lead = await prisma.lead.create({
      data: {
        name,
        email,
        phone,
        company,
        interest,
        source: "website",
      },
    })

    // 2. ส่งแจ้งเตือนเข้ากลุ่ม LINE ผ่าน LINE Messaging API (ไม่ให้ error การส่งแจ้งเตือนทำให้บันทึก Lead ล้มเหลว)
    try {
      const interestText = interest
        ? interestLabels[interest] || interest
        : "-"
      await pushMessageToGroup(
        `🔔 Lead ใหม่จากเว็บไซต์!\n` +
          `👤 ชื่อ: ${lead.name}\n` +
          `📧 อีเมล: ${lead.email}\n` +
          `📱 โทร: ${lead.phone || "-"}\n` +
          `🏢 บริษัท: ${lead.company || "-"}\n` +
          `💡 สนใจ: ${interestText}\n` +
          `🕐 เวลา: ${new Date().toLocaleString("th-TH")}`
      )
    } catch (pushError) {
      console.warn("⚠️ ส่งแจ้งเตือน LINE ไม่สำเร็จ:", pushError)
    }

    // 3. ส่ง Lead ไปยัง n8n Webhook (ถ้าตั้งค่าไว้)
    const n8nWebhookUrl = process.env.N8N_WEBHOOK_URL
    if (n8nWebhookUrl) {
      fetch(n8nWebhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...lead,
          timestamp: lead.createdAt.toISOString(),
        }),
      }).catch((err) => console.warn("⚠️ ส่งต่อไป n8n ไม่สำเร็จ:", err))
    }

    return NextResponse.json({
      message: "ขอบคุณสำหรับความสนใจ! ทีมงานจะติดต่อกลับภายใน 24 ชั่วโมง",
      success: true,
    })
  } catch (error: unknown) {
    console.error("Lead API Error:", error)
    return NextResponse.json(
      { error: "เกิดข้อผิดพลาด กรุณาลองใหม่" },
      { status: 500 }
    )
  }
}

// GET — ดึงรายการ Lead ทั้งหมด (Admin / Manager เท่านั้น)
export async function GET() {
  try {
    const session = await auth.api.getSession({
      headers: await headers(),
    })

    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const roles = (session.user.role ?? "user")
      .split(",")
      .map((r: string) => r.trim())
    if (!roles.includes("admin") && !roles.includes("manager")) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 })
    }

    const leads = await prisma.lead.findMany({
      orderBy: { createdAt: "desc" },
    })
    return NextResponse.json(leads)
  } catch (error: unknown) {
    console.error("Lead GET Error:", error)
    return NextResponse.json(
      { error: "เกิดข้อผิดพลาด" },
      { status: 500 }
    )
  }
}
