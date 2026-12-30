import { prisma } from "@/lib/prisma"
import { auth } from "@/lib/auth"
import { isAdminRole, normalizeVisibility } from "@/lib/rbac"
import { headers } from "next/headers"
import { NextRequest, NextResponse } from "next/server"

// GET — ดึงเอกสารตาม ID
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }
  if (!isAdminRole(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  const { id } = await params

  const document = await prisma.knowledgeDocument.findUnique({
    where: { id },
  })

  if (!document) {
    return NextResponse.json({ error: "Not found" }, { status: 404 })
  }

  return NextResponse.json({ document })
}

// PUT — แก้ไขเอกสาร
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }
  if (!isAdminRole(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  const { id } = await params
  const { title, content, visibility } = await request.json()

  if (
    !title ||
    typeof title !== "string" ||
    !title.trim() ||
    !content ||
    typeof content !== "string" ||
    !content.trim()
  ) {
    return NextResponse.json(
      { error: "Title and content are required" },
      { status: 400 }
    )
  }

  const existing = await prisma.knowledgeDocument.findUnique({ where: { id } })
  if (!existing) {
    return NextResponse.json({ error: "Not found" }, { status: 404 })
  }

  const nextTitle = title.trim()
  const nextContent = content.trim()
  const nextVisibility =
    visibility !== undefined
      ? normalizeVisibility(visibility)
      : normalizeVisibility(existing.visibility)
  const contentChanged = nextContent !== existing.content

  const document = await prisma.knowledgeDocument.update({
    where: { id },
    data: {
      title: nextTitle,
      content: nextContent,
      visibility: nextVisibility,
      isIndexed: contentChanged ? false : existing.isIndexed, // ถ้าเนื้อหาเปลี่ยนต้อง re-index ใหม่
    },
  })

  // ซิงก์ visibility ไปยัง chunks เดิมใน Vector DB ทันที (ป้องกันข้อมูลรั่วเมื่อสลับ Public ↔ Internal)
  await prisma.$executeRaw`
    UPDATE document
    SET metadata = jsonb_set(
      COALESCE(metadata, '{}'::jsonb),
      '{visibility}',
      to_jsonb(${nextVisibility}::text),
      true
    )
    WHERE metadata->>'documentId' = ${id}
  `

  return NextResponse.json({ document })
}

// DELETE — ลบเอกสาร + ลบ chunks ใน Vector DB ด้วย
export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }
  if (!isAdminRole(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  const { id } = await params

  const existing = await prisma.knowledgeDocument.findUnique({ where: { id } })
  if (!existing) {
    return NextResponse.json({ error: "Not found" }, { status: 404 })
  }

  // 1. ลบ chunks ที่เกี่ยวข้องออกจาก document table (Vector DB)
  await prisma.$executeRaw`
    DELETE FROM document
    WHERE metadata->>'documentId' = ${id}
  `

  // 2. ลบเอกสารจาก knowledge_document table
  await prisma.knowledgeDocument.delete({ where: { id } })

  return NextResponse.json({ message: "Deleted successfully" })
}
