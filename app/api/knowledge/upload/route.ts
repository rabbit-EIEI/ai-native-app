import { prisma } from "@/lib/prisma"
import { auth } from "@/lib/auth"
import { isAdminRole, normalizeVisibility } from "@/lib/rbac"
import { extractTextWithGeminiOCR } from "@/lib/gemini"
import { parse as csvParse } from "csv-parse/sync"
import ExcelJS from "exceljs"
import { headers } from "next/headers"
import { NextRequest, NextResponse } from "next/server"

function cellValueToString(val: ExcelJS.CellValue): string {
  if (val === null || val === undefined) return ""
  if (typeof val === "string" || typeof val === "number" || typeof val === "boolean") {
    return String(val)
  }
  if (val instanceof Date) {
    return val.toISOString().split("T")[0]
  }
  if (typeof val === "object") {
    if ("richText" in val && Array.isArray(val.richText)) {
      return val.richText.map((part) => part.text).join("")
    }
    if ("result" in val) {
      return cellValueToString((val.result as ExcelJS.CellValue) ?? null)
    }
    if ("text" in val) {
      return typeof val.text === "string"
        ? val.text
        : cellValueToString((val.text as ExcelJS.CellValue) ?? null)
    }
  }
  return ""
}

// ฟังก์ชันดึงข้อความจากไฟล์ต่างๆ
async function extractTextFromFile(
  buffer: Buffer,
  arrayBuffer: ArrayBuffer,
  fileName: string
): Promise<string> {
  const extension = fileName.split(".").pop()?.toLowerCase()

  switch (extension) {
    case "txt":
    case "md":
      return buffer.toString("utf-8")

    case "csv": {
      const rawCsv = buffer.toString("utf-8")
      const records = csvParse(rawCsv, {
        columns: true,
        skip_empty_lines: true,
      }) as Record<string, string>[]

      if (records.length === 0) return rawCsv

      return records
        .map((row) =>
          Object.entries(row)
            .map(([key, value]) => `${key}: ${value}`)
            .join(", ")
        )
        .join("\n\n")
    }

    case "pdf": {
      const { PDFParse } = await import("pdf-parse")
      const parser = new PDFParse({ data: buffer })
      try {
        const textResult = await parser.getText()
        const cleanedText = textResult.text
          .replace(/--\s*\d+\s+of\s+\d+\s*--/g, "")
          .trim()

        if (cleanedText.length < 50) {
          return await extractTextWithGeminiOCR(buffer, "application/pdf")
        }

        return textResult.text
      } finally {
        await parser.destroy()
      }
    }

    case "docx": {
      const mammoth = await import("mammoth")
      const result = await mammoth.default.extractRawText({ buffer })
      return result.value.trim()
    }

    case "doc": {
      const WordExtractor = (await import("word-extractor")).default
      const extractor = new WordExtractor()
      const doc = await extractor.extract(buffer)
      return doc.getBody().trim()
    }

    case "xlsx": {
      const workbook = new ExcelJS.Workbook()
      await workbook.xlsx.load(arrayBuffer)

      const sheetSections: string[] = []
      for (const worksheet of workbook.worksheets) {
        if (worksheet.rowCount < 2 || worksheet.columnCount < 1) continue

        const headerRow = worksheet.getRow(1)
        const headers: string[] = []
        for (let col = 1; col <= worksheet.columnCount; col++) {
          const headerText = cellValueToString(headerRow.getCell(col).value).trim()
          headers.push(headerText || `Column_${col}`)
        }

        const rowTexts: string[] = []
        for (let rowNumber = 2; rowNumber <= worksheet.rowCount; rowNumber++) {
          const row = worksheet.getRow(rowNumber)
          if (!row.hasValues) continue

          const pairs: string[] = []
          for (let col = 1; col <= headers.length; col++) {
            const valueText = cellValueToString(row.getCell(col).value).trim()
            if (valueText) {
              pairs.push(`${headers[col - 1]}: ${valueText}`)
            }
          }

          if (pairs.length > 0) {
            rowTexts.push(pairs.join(", "))
          }
        }

        if (rowTexts.length > 0) {
          sheetSections.push(`[Sheet: ${worksheet.name}]\n${rowTexts.join("\n")}`)
        }
      }

      return sheetSections.join("\n\n")
    }

    default:
      throw new Error(`Unsupported file type: ${extension}`)
  }
}

export async function POST(request: NextRequest) {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }
  if (!isAdminRole(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  const formData = await request.formData()
  const file = formData.get("file") as File | null
  const title = formData.get("title") as string | null
  const visibility = normalizeVisibility(formData.get("visibility"))

  if (!file) {
    return NextResponse.json({ error: "No file uploaded" }, { status: 400 })
  }

  // ตรวจสอบประเภทไฟล์
  const allowedTypes = ["pdf", "csv", "txt", "md", "docx", "doc", "xlsx"]
  const extension = file.name.split(".").pop()?.toLowerCase()
  if (!extension || !allowedTypes.includes(extension)) {
    return NextResponse.json(
      { error: "Supported file types: PDF, CSV, TXT, MD, DOCX, DOC, XLSX" },
      { status: 400 }
    )
  }

  // ตรวจสอบขนาดไฟล์ (จำกัด 10MB)
  const MAX_SIZE = 10 * 1024 * 1024
  if (file.size > MAX_SIZE) {
    return NextResponse.json(
      { error: "File size must not exceed 10MB" },
      { status: 400 }
    )
  }

  try {
    // อ่านไฟล์เป็น Buffer
    const arrayBuffer = await file.arrayBuffer()
    const buffer = Buffer.from(arrayBuffer)

    // ดึงข้อความจากไฟล์
    const content = await extractTextFromFile(buffer, arrayBuffer, file.name)

    if (!content.trim()) {
      return NextResponse.json(
        { error: "ไม่สามารถดึงข้อความจากไฟล์ได้" },
        { status: 400 }
      )
    }

    // บันทึกลง Database
    const document = await prisma.knowledgeDocument.create({
      data: {
        title: title?.trim() || file.name.replace(/\.[^/.]+$/, ""),
        content,
        source: file.name,
        fileType: extension,
        fileSize: file.size,
        visibility,
        createdBy: session.user.id,
      },
    })

    return NextResponse.json(
      {
        document,
        message: `อัปโหลด ${file.name} สำเร็จ (${content.length} ตัวอักษร)`,
      },
      { status: 201 }
    )
  } catch (error: unknown) {
    console.error("File upload error:", error)
    const message = error instanceof Error ? error.message : "Upload failed"
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
