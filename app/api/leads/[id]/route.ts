import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { auth } from "@/lib/auth"
import { headers } from "next/headers"

const VALID_STATUSES = ["new", "contacted", "qualified", "converted"] as const

async function requireManagerOrAdmin() {
  const session = await auth.api.getSession({
    headers: await headers(),
  })

  if (!session) {
    return {
      error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    }
  }

  const roles = (session.user.role ?? "user")
    .split(",")
    .map((r: string) => r.trim())
  if (!roles.includes("admin") && !roles.includes("manager")) {
    return {
      error: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    }
  }

  return { session }
}

// PATCH — อัปเดตสถานะ Lead
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authCheck = await requireManagerOrAdmin()
  if (authCheck.error) return authCheck.error

  try {
    const { id } = await params
    const body = await request.json().catch(() => null)
    const status = typeof body?.status === "string" ? body.status.trim() : ""

    if (!VALID_STATUSES.includes(status as (typeof VALID_STATUSES)[number])) {
      return NextResponse.json(
        { error: `สถานะไม่ถูกต้อง — ต้องเป็น: ${VALID_STATUSES.join(", ")}` },
        { status: 400 }
      )
    }

    const lead = await prisma.lead.update({
      where: { id },
      data: { status },
    })

    return NextResponse.json(lead)
  } catch (error: unknown) {
    const err = error as { code?: string }
    console.error("Lead PATCH Error:", error)
    if (err?.code === "P2025") {
      return NextResponse.json(
        { error: "ไม่พบ Lead นี้" },
        { status: 404 }
      )
    }
    return NextResponse.json(
      { error: "เกิดข้อผิดพลาด กรุณาลองใหม่" },
      { status: 500 }
    )
  }
}

// GET — ดึงข้อมูล Lead รายตัว
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authCheck = await requireManagerOrAdmin()
  if (authCheck.error) return authCheck.error

  try {
    const { id } = await params
    const lead = await prisma.lead.findUnique({ where: { id } })

    if (!lead) {
      return NextResponse.json(
        { error: "ไม่พบ Lead นี้" },
        { status: 404 }
      )
    }

    return NextResponse.json(lead)
  } catch (error: unknown) {
    console.error("Lead GET Error:", error)
    return NextResponse.json(
      { error: "เกิดข้อผิดพลาด" },
      { status: 500 }
    )
  }
}
