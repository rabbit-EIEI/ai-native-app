import fs from "fs"
import path from "path"
import { PDFParse } from "pdf-parse"
import { parse as csvParse } from "csv-parse/sync"
import mammoth from "mammoth"
import WordExtractor from "word-extractor"
import ExcelJS from "exceljs"
import { extractTextWithGeminiOCR } from "./gemini"

export const SUPPORTED_EXTENSIONS = [
  ".txt",
  ".md",
  ".csv",
  ".pdf",
  ".docx",
  ".doc",
  ".xlsx",
] as const

export interface LoadedDocument {
  content: string
  metadata: {
    source: string
    type: string
    pages?: number
    ocr?: boolean
    sheets?: string[]
  }
}

// อ่านไฟล์ TXT
export async function loadTextFile(filePath: string): Promise<LoadedDocument> {
  const content = fs.readFileSync(filePath, "utf-8")
  return {
    content,
    metadata: {
      source: path.basename(filePath),
      type: "txt",
    },
  }
}

// อ่านไฟล์ Markdown (.md)
export async function loadMarkdownFile(filePath: string): Promise<LoadedDocument> {
  const content = fs.readFileSync(filePath, "utf-8")
  return {
    content,
    metadata: {
      source: path.basename(filePath),
      type: "md",
    },
  }
}

// อ่านไฟล์ CSV — แปลงแต่ละ row เป็นข้อความภาษาธรรมชาติเพื่อให้ semantic search ทำงานได้ดี
export async function loadCSVFile(filePath: string): Promise<LoadedDocument> {
  const content = fs.readFileSync(filePath, "utf-8")
  const records = csvParse(content, {
    columns: true,
    skip_empty_lines: true,
  }) as Record<string, string>[]

  // แปลงแต่ละ row เป็นประโยคภาษาธรรมชาติ
  const naturalTextRows = records.map((row) => {
    return Object.entries(row)
      .map(([key, value]) => `${key}: ${value}`)
      .join(", ")
  })

  return {
    content: naturalTextRows.join("\n\n"),
    metadata: {
      source: path.basename(filePath),
      type: "csv",
    },
  }
}

// อ่านไฟล์ PDF
export async function loadPDFFile(filePath: string): Promise<LoadedDocument> {
  const dataBuffer = fs.readFileSync(filePath)

  // 1. ส่ง { data: Buffer } เข้าไปใน Constructor
  const parser = new PDFParse({ data: dataBuffer })

  try {
    // 2. ใช้ getText() เพื่อดึงเนื้อหาข้อความ
    const textResult = await parser.getText()

    // 3. ใช้ getInfo() เพื่อดึงจำนวนหน้า (ใน v2 จะเก็บใน property .total)
    const infoResult = await parser.getInfo()

    // 4. ตรวจสอบว่ามีข้อความดิจิทัลจริงหรือไม่ (ตัด page marker "-- N of M --" ของ pdf-parse v2 ออกก่อน)
    const cleanedText = textResult.text.replace(/--\s*\d+\s+of\s+\d+\s*--/g, "").trim()

    if (cleanedText.length < 50) {
      console.log(`🔍 ไม่พบข้อความดิจิทัลใน ${path.basename(filePath)} → กำลังใช้ Gemini OCR...`)
      const ocrText = await extractTextWithGeminiOCR(dataBuffer, "application/pdf")

      return {
        content: ocrText,
        metadata: {
          source: path.basename(filePath),
          type: "pdf",
          pages: infoResult.total,
          ocr: true,
        },
      }
    }

    return {
      content: textResult.text,
      metadata: {
        source: path.basename(filePath),
        type: "pdf",
        pages: infoResult.total,
        ocr: false,
      },
    }
  } catch (error) {
    console.error("Error parsing PDF:", error)
    throw error
  } finally {
    // 4. สำคัญมากใน v2: ต้องเรียก destroy() เสมอเพื่อคืนหน่วยความจำ
    await parser.destroy()
  }
}

// แปลงค่า Cell ของ ExcelJS เป็นข้อความ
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

// อ่านไฟล์ Word (.docx)
export async function loadDocxFile(filePath: string): Promise<LoadedDocument> {
  const result = await mammoth.extractRawText({ path: filePath })
  return {
    content: result.value.trim(),
    metadata: {
      source: path.basename(filePath),
      type: "docx",
    },
  }
}

// อ่านไฟล์ Word รุ่นเก่า (.doc)
export async function loadDocFile(filePath: string): Promise<LoadedDocument> {
  const extractor = new WordExtractor()
  const doc = await extractor.extract(filePath)
  return {
    content: doc.getBody().trim(),
    metadata: {
      source: path.basename(filePath),
      type: "doc",
    },
  }
}

// อ่านไฟล์ Excel (.xlsx) — แปลงแต่ละแถวเป็นข้อความ header: value
export async function loadExcelFile(filePath: string): Promise<LoadedDocument> {
  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.readFile(filePath)

  const sheets: string[] = []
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
      sheets.push(worksheet.name)
      sheetSections.push(`[Sheet: ${worksheet.name}]\n${rowTexts.join("\n")}`)
    }
  }

  return {
    content: sheetSections.join("\n\n"),
    metadata: {
      source: path.basename(filePath),
      type: "xlsx",
      sheets,
    },
  }
}

// อ่านไฟล์อัตโนมัติตาม extension
export async function loadDocument(filePath: string): Promise<LoadedDocument> {
  const ext = path.extname(filePath).toLowerCase()

  switch (ext) {
    case ".txt":
      return loadTextFile(filePath)
    case ".md":
      return loadMarkdownFile(filePath)
    case ".csv":
      return loadCSVFile(filePath)
    case ".pdf":
      return loadPDFFile(filePath)
    case ".docx":
      return loadDocxFile(filePath)
    case ".doc":
      return loadDocFile(filePath)
    case ".xlsx":
      return loadExcelFile(filePath)
    default:
      throw new Error(`Unsupported file type: ${ext}`)
  }
}
