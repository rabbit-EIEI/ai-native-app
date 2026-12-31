export const MAX_LINE_AUDIO_DURATION_MS = 60_000
export const MAX_LINE_AUDIO_BYTES = 10 * 1024 * 1024

export interface LineMentionee {
  index: number
  length: number
  type?: string
  isSelf?: boolean
}

// เรียงจากคำยาวไปคำสั้น เพื่อให้จับคำเรียกแบบเต็มได้ก่อน (เช่น "ถาม บอท" / "ถามบอท" ก่อน "บอท")
export const VOICE_GROUP_TRIGGERS = [
  "ถาม บอท",
  "ถาม บอต",
  "ถามบอท",
  "ถามบอต",
  "น้องบอท",
  "น้องบอต",
  "เฮ้บอท",
  "เอไอบอท",
  "บอทครับ",
  "บอทค่ะ",
  "บอตครับ",
  "บอตค่ะ",
  "hey bot",
  "ask bot",
  "บอท",
  "บอต",
  "บ๊อต",
  "บ๊อท",
  "/bot",
  "@bot",
  "!ask",
  "/ถาม",
  "bot",
] as const

export const TEXT_GROUP_TRIGGERS = [
  "ถาม บอท",
  "ถามบอท",
  "น้องบอท",
  "บอทครับ",
  "บอทค่ะ",
  "/bot",
  "@bot",
  "!ask",
  "/ถาม",
  "บอท",
] as const

const SUPPORTED_AUDIO_MIME_TYPES = new Set([
  "audio/m4a",
  "audio/aac",
  "audio/mp3",
  "audio/mpeg",
  "audio/wav",
  "audio/ogg",
  "audio/flac",
  "audio/aiff",
  "audio/opus",
  "audio/webm",
])

const AUDIO_MIME_ALIASES: Record<string, string> = {
  "audio/x-m4a": "audio/m4a",
  "audio/mp4": "audio/m4a",
  "audio/mp4a-latm": "audio/m4a",
  "video/mp4": "audio/m4a",
  "audio/x-wav": "audio/wav",
  "audio/x-aac": "audio/aac",
}

const LEADING_QUOTE_REGEX = /^[\s"'“”‘’]+/
const LEADING_SEPARATOR_REGEX = /^[\s,:;!?'"“”‘’\-–—]+/
const POLITE_FILLER_REGEX =
  /^(?:หน่อย|ครับผม|นะครับ|นะคะ|ครับ|ค่ะ|คะ|นะ)(?=[\s,:;!?]|$)/

function stripLeadingFillers(text: string): string {
  let remainder = text.replace(LEADING_SEPARATOR_REGEX, "").trim()
  // ลบคำลงท้าย/คำสุภาพที่ต่อท้ายคำเรียก เช่น "ถามบอทหน่อย ..." → "..."
  while (POLITE_FILLER_REGEX.test(remainder)) {
    remainder = remainder
      .replace(POLITE_FILLER_REGEX, "")
      .replace(LEADING_SEPARATOR_REGEX, "")
      .trim()
  }
  return remainder
}

function extractByTriggers(
  text: string,
  triggers: readonly string[]
): { triggered: boolean; question: string } {
  const cleaned = text.replace(LEADING_QUOTE_REGEX, "").trim()
  if (!cleaned) {
    return { triggered: false, question: "" }
  }

  const lower = cleaned.toLowerCase()
  const matched = triggers.find((trigger) => {
    const t = trigger.toLowerCase()
    if (!lower.startsWith(t)) return false
    // กันคำภาษาอังกฤษที่ขึ้นต้นคล้ายกัน เช่น "bottom" ไม่ควรทริกเกอร์ "bot"
    if (/[a-z0-9]$/.test(t) && lower.length > t.length) {
      return !/[a-z0-9]/.test(lower[t.length])
    }
    return true
  })

  if (!matched) {
    return { triggered: false, question: "" }
  }

  return {
    triggered: true,
    question: stripLeadingFillers(cleaned.slice(matched.length)),
  }
}

export function normalizeAudioMimeType(contentType?: string | null): string {
  if (!contentType) return "audio/m4a"
  const baseType = contentType.split(";")[0]?.trim().toLowerCase() ?? ""
  const mapped = AUDIO_MIME_ALIASES[baseType] ?? baseType
  return SUPPORTED_AUDIO_MIME_TYPES.has(mapped) ? mapped : "audio/m4a"
}

export function extractVoiceGroupQuestion(transcript: string): {
  triggered: boolean
  question: string
} {
  return extractByTriggers(transcript, VOICE_GROUP_TRIGGERS)
}

export function extractTextGroupQuestion(
  text: string,
  mentionees?: LineMentionee[]
): { triggered: boolean; question: string } {
  // 1. รองรับการกดแท็ก @ชื่อบอท ในกลุ่ม LINE โดยตรง (isSelf === true)
  const selfMentions = Array.isArray(mentionees)
    ? mentionees
        .filter(
          (m) =>
            m?.isSelf === true &&
            typeof m.index === "number" &&
            typeof m.length === "number" &&
            m.index >= 0 &&
            m.length > 0
        )
        .sort((a, b) => b.index - a.index)
    : []

  if (selfMentions.length > 0) {
    let withoutMentions = text
    for (const mention of selfMentions) {
      withoutMentions =
        withoutMentions.slice(0, mention.index) +
        " " +
        withoutMentions.slice(mention.index + mention.length)
    }
    return {
      triggered: true,
      question: stripLeadingFillers(withoutMentions),
    }
  }

  // 2. Fallback: เช็กคำเรียกนำหน้าแบบพิมพ์ เช่น /bot, @bot, บอท, ถามบอท
  return extractByTriggers(text, TEXT_GROUP_TRIGGERS)
}

export async function downloadLineAudioContent(
  messageId: string,
  accessToken: string
): Promise<{ buffer: Buffer; mimeType: string }> {
  if (!accessToken) {
    throw new Error("LINE_CHANNEL_ACCESS_TOKEN is not configured")
  }

  const url = `https://api-data.line.me/v2/bot/message/${encodeURIComponent(messageId)}/content`
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  })

  if (!res.ok) {
    const errBody = await res.text().catch(() => "")
    throw new Error(
      `Failed to download LINE audio (${res.status}): ${errBody.slice(0, 200)}`
    )
  }

  const contentLengthHeader = res.headers.get("content-length")
  if (contentLengthHeader) {
    const contentLength = Number(contentLengthHeader)
    if (Number.isFinite(contentLength) && contentLength > MAX_LINE_AUDIO_BYTES) {
      throw new Error(`LINE audio exceeds size limit (${contentLength} bytes)`)
    }
  }

  const arrayBuffer = await res.arrayBuffer()
  const buffer = Buffer.from(arrayBuffer)

  if (buffer.length === 0) {
    throw new Error("LINE audio content is empty")
  }
  if (buffer.length > MAX_LINE_AUDIO_BYTES) {
    throw new Error(`LINE audio exceeds size limit (${buffer.length} bytes)`)
  }

  return {
    buffer,
    mimeType: normalizeAudioMimeType(res.headers.get("content-type")),
  }
}
