export interface TextChunk {
  content: string
  metadata: {
    source: string
    chunkIndex: number
    totalChunks?: number
    heading?: string
  }
}

export interface SplitOptions {
  chunkSize?: number      // ขนาด chunk สูงสุด (จำนวนตัวอักษร)
  chunkOverlap?: number   // ส่วนที่ซ้อนทับกัน (จำนวนตัวอักษร)
  source?: string         // ชื่อไฟล์ต้นทาง
  splitByHeading?: boolean // แบ่งตามหัวข้อ (# / [หัวข้อ]) ก่อนหรือไม่
}

interface HeadingSection {
  heading?: string
  content: string
}

const DEFAULT_SEPARATORS = ["\n\n", "\n", ". ", "? ", "! ", " "]

// แบ่งคำภาษาไทย/อังกฤษด้วย Intl.Segmenter เพื่อไม่ให้ตัดกลางคำหรือสระ/วรรณยุกต์
const thaiWordSegmenter =
  typeof Intl !== "undefined" && typeof Intl.Segmenter === "function"
    ? new Intl.Segmenter("th", { granularity: "word" })
    : null

function segmentWords(text: string): string[] {
  if (!text) return []
  if (thaiWordSegmenter) {
    return Array.from(thaiWordSegmenter.segment(text), (s) => s.segment)
  }
  return Array.from(text)
}

// ตัดข้อความที่ยาวเกิน maxLen โดยไม่ให้แตกกลาง surrogate pair
function hardSplitByLength(text: string, maxLen: number): string[] {
  const chars = Array.from(text)
  const parts: string[] = []
  for (let i = 0; i < chars.length; i += maxLen) {
    const slice = chars.slice(i, i + maxLen).join("").trim()
    if (slice) parts.push(slice)
  }
  return parts
}

// แยกเอกสารตามหัวข้อ Markdown (#, ##, ###...) หรือหัวข้อแบบ [ชื่อหัวข้อ]
function splitIntoHeadingSections(text: string): HeadingSection[] {
  const lines = text.split("\n")
  const sections: HeadingSection[] = []

  let currentHeading: string | undefined
  let currentLines: string[] = []
  let inCodeBlock = false

  const flush = () => {
    const content = currentLines.join("\n").trim()
    if (content) {
      sections.push({
        ...(currentHeading ? { heading: currentHeading } : {}),
        content,
      })
    }
    currentLines = []
  }

  for (const line of lines) {
    const trimmed = line.trim()

    if (trimmed.startsWith("```")) {
      inCodeBlock = !inCodeBlock
      currentLines.push(line)
      continue
    }

    if (!inCodeBlock) {
      const mdMatch = trimmed.match(/^#{1,6}\s+(.+?)\s*$/)
      const bracketMatch = !mdMatch
        ? trimmed.match(/^\[([^\[\]\n]+)\]\s*$/)
        : null
      const headingText = mdMatch?.[1]?.trim() || bracketMatch?.[1]?.trim()

      if (headingText) {
        flush()
        currentHeading = headingText
        currentLines.push(line)
        continue
      }
    }

    currentLines.push(line)
  }

  flush()

  if (sections.length === 0) {
    const trimmed = text.trim()
    return trimmed ? [{ content: trimmed }] : []
  }

  return sections
}

// รวมชิ้นส่วนย่อยกลับเป็น chunk ให้ไม่เกิน maxSize
function mergePieces(
  pieces: string[],
  separator: string,
  maxSize: number
): string[] {
  const merged: string[] = []
  let current = ""

  for (const rawPiece of pieces) {
    const piece = rawPiece.trim()
    if (!piece) continue

    if (!current) {
      current = piece
      continue
    }

    const candidate = `${current}${separator}${piece}`
    if (candidate.length <= maxSize) {
      current = candidate
    } else {
      merged.push(current)
      current = piece
    }
  }

  if (current) {
    merged.push(current)
  }

  return merged
}

// แบ่งด้วยขอบเขตคำ (รองรับภาษาไทยที่ไม่มีเว้นวรรค)
function splitByWordSegments(text: string, maxSize: number): string[] {
  const words = segmentWords(text)
  const chunks: string[] = []
  let current = ""

  for (const word of words) {
    if (word.length > maxSize) {
      if (current.trim()) {
        chunks.push(current.trim())
        current = ""
      }
      chunks.push(...hardSplitByLength(word, maxSize))
      continue
    }

    if (current.length + word.length <= maxSize) {
      current += word
    } else {
      if (current.trim()) {
        chunks.push(current.trim())
      }
      current = word.trimStart()
    }
  }

  if (current.trim()) {
    chunks.push(current.trim())
  }

  return chunks
}

// Recursive Splitter: \n\n -> \n -> ประโยค -> เว้นวรรค -> ตัดคำไทย (Intl.Segmenter)
function recursiveSplit(
  text: string,
  maxSize: number,
  separators: string[] = DEFAULT_SEPARATORS
): string[] {
  const trimmed = text.trim()
  if (!trimmed) return []
  if (trimmed.length <= maxSize) return [trimmed]

  const sepIndex = separators.findIndex((sep) => trimmed.includes(sep))
  if (sepIndex === -1) {
    return splitByWordSegments(trimmed, maxSize)
  }

  const separator = separators[sepIndex]
  const nextSeparators = separators.slice(sepIndex + 1)

  // แยกข้อความด้วย separator ปัจจุบัน (เก็บเครื่องหมายจบประโยคไว้กับประโยคก่อนหน้า)
  const rawParts = trimmed.split(separator)
  const keepSuffix =
    separator === ". " || separator === "? " || separator === "! "
  const suffixChar = keepSuffix ? separator.trim() : ""

  const normalizedParts = rawParts
    .map((part, idx) =>
      keepSuffix && idx < rawParts.length - 1 ? `${part}${suffixChar}` : part
    )
    .map((part) => part.trim())
    .filter(Boolean)

  if (normalizedParts.length <= 1) {
    return recursiveSplit(trimmed, maxSize, nextSeparators)
  }

  const refinedParts: string[] = []
  for (const part of normalizedParts) {
    if (part.length <= maxSize) {
      refinedParts.push(part)
    } else {
      refinedParts.push(...recursiveSplit(part, maxSize, nextSeparators))
    }
  }

  return mergePieces(refinedParts, keepSuffix ? " " : separator, maxSize)
}

// ดึงข้อความส่วนท้ายความยาวไม่เกิน maxOverlap โดยชิดขอบเขตคำไทย/อังกฤษ
function getOverlapTail(text: string, maxOverlap: number): string {
  if (maxOverlap <= 0 || !text) return ""

  const words = segmentWords(text)
  let tail = ""

  for (let i = words.length - 1; i >= 0; i--) {
    const candidate = `${words[i]}${tail}`
    if (candidate.length > maxOverlap) {
      break
    }
    tail = candidate
  }

  return tail.trim()
}

// นำส่วน overlap จาก chunk ก่อนหน้ามาต่อหน้า chunk ถัดไป โดยไม่ให้เกิน maxSize
function applyOverlap(
  chunks: string[],
  maxSize: number,
  maxOverlap: number
): string[] {
  if (maxOverlap <= 0 || chunks.length <= 1) return chunks

  const result: string[] = [chunks[0]]

  for (let i = 1; i < chunks.length; i++) {
    const piece = chunks[i]
    const overlap = getOverlapTail(chunks[i - 1], maxOverlap)

    if (overlap && !piece.startsWith(overlap)) {
      const joiner = /\s$/.test(overlap) || /^\s/.test(piece) ? "" : " "
      const combined = `${overlap}${joiner}${piece}`
      result.push(combined.length <= maxSize ? combined : piece)
    } else {
      result.push(piece)
    }
  }

  return result
}

export function splitTextIntoChunks(
  text: string,
  options: SplitOptions = {}
): TextChunk[] {
  const {
    chunkSize = 1000,
    chunkOverlap = 200,
    source = "unknown",
    splitByHeading = true,
  } = options

  const normalizedText = text.replace(/\r\n?/g, "\n").trim()
  if (!normalizedText) return []

  const safeChunkSize = Math.max(1, Math.floor(chunkSize))
  const safeOverlap =
    safeChunkSize > 2
      ? Math.max(
          0,
          Math.min(Math.floor(chunkOverlap), Math.floor(safeChunkSize / 2) - 1)
        )
      : 0

  const sections = splitByHeading
    ? splitIntoHeadingSections(normalizedText)
    : [{ content: normalizedText }]

  const rawChunks: Array<{ content: string; heading?: string }> = []

  for (const section of sections) {
    if (section.content.length <= safeChunkSize) {
      rawChunks.push({
        content: section.content,
        ...(section.heading ? { heading: section.heading } : {}),
      })
      continue
    }

    // กันพื้นที่ให้ส่วน overlap เพื่อไม่ให้ผลลัพธ์สุดท้ายเกิน chunkSize
    const bodyLimit =
      safeOverlap > 0
        ? Math.max(1, safeChunkSize - safeOverlap - 1)
        : safeChunkSize

    const splitParts = recursiveSplit(section.content, bodyLimit)
    const overlappedParts = applyOverlap(splitParts, safeChunkSize, safeOverlap)

    for (const part of overlappedParts) {
      const trimmed = part.trim()
      if (!trimmed) continue
      rawChunks.push({
        content: trimmed,
        ...(section.heading ? { heading: section.heading } : {}),
      })
    }
  }

  const totalChunks = rawChunks.length

  return rawChunks.map((chunk, chunkIndex) => ({
    content: chunk.content,
    metadata: {
      source,
      chunkIndex,
      totalChunks,
      ...(chunk.heading ? { heading: chunk.heading } : {}),
    },
  }))
}
