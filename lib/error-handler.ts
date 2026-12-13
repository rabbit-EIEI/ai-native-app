export class AIError extends Error {
  constructor(
    message: string,
    public code: string,
    public statusCode: number = 500
  ) {
    super(message)
    this.name = "AIError"
  }
}

export function handleAIError(error: unknown): AIError {
  if (error instanceof AIError) {
    return error
  }

  const err = error as { status?: number; code?: string; message?: string }
  const status = err?.status
  const code = err?.code
  const message = err?.message || ""

  // Rate Limit (Gemini 429 / RESOURCE_EXHAUSTED หรือ OpenAI 429)
  if (
    status === 429 ||
    message.includes("429") ||
    message.includes("RESOURCE_EXHAUSTED")
  ) {
    return new AIError(
      "ระบบ AI ของร้านไม่ว่าง กรุณาลองใหม่ในอีกสักครู่",
      "RATE_LIMIT",
      429
    )
  }

  // Service Unavailable / Overloaded (Gemini 503)
  if (
    status === 503 ||
    message.includes("503") ||
    message.includes("UNAVAILABLE") ||
    message.toLowerCase().includes("overloaded") ||
    message.toLowerCase().includes("high demand")
  ) {
    return new AIError(
      "ระบบ AI กำลังมีผู้ใช้งานหนาแน่น กรุณาลองใหม่อีกครั้ง",
      "SERVICE_UNAVAILABLE",
      503
    )
  }

  // Invalid API Key / Permission
  if (
    status === 401 ||
    status === 403 ||
    message.includes("API_KEY_INVALID") ||
    message.includes("PERMISSION_DENIED")
  ) {
    return new AIError(
      "การเชื่อมต่อ AI มีปัญหา กรุณาติดต่อผู้ดูแลระบบร้าน",
      "AUTH_ERROR",
      500
    )
  }

  // Model Not Found
  if (status === 404 || message.includes("NOT_FOUND")) {
    return new AIError(
      "ไม่พบโมเดล AI ที่กำหนด กรุณาติดต่อผู้ดูแลระบบร้าน",
      "MODEL_NOT_FOUND",
      500
    )
  }

  // Context Too Long
  if (
    code === "context_length_exceeded" ||
    message.includes("exceeds the maximum number of tokens") ||
    message.includes("token count")
  ) {
    return new AIError(
      "ข้อมูลสินค้า/FAQ มากเกินไป กรุณาถามคำถามให้เจาะจงขึ้น",
      "CONTEXT_TOO_LONG",
      400
    )
  }

  // Generic Error
  return new AIError(
    "เกิดข้อผิดพลาดภายในระบบร้าน กรุณาลองใหม่อีกครั้ง",
    "INTERNAL_ERROR",
    500
  )
}

// Alias เพื่อรองรับชื่อฟังก์ชันตามเอกสาร Day 7
export const handleOpenAIError = handleAIError

export async function withRetry<T>(
  fn: () => Promise<T>,
  maxRetries: number = 3,
  delayMs: number = 1000
): Promise<T> {
  let lastError: unknown

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await fn()
    } catch (error: unknown) {
      lastError = error
      const err = error as { status?: number; message?: string }
      const status = err?.status
      const message = err?.message || String(error)
      console.warn(`Attempt ${attempt}/${maxRetries} failed:`, message)

      // ไม่ retry error ที่ลองซ้ำก็ไม่หาย (เช่น 400/401/403/404)
      if (status && [400, 401, 403, 404].includes(status)) {
        throw error
      }

      if (attempt < maxRetries) {
        const shouldBackoffMore =
          status === 429 ||
          status === 503 ||
          message.includes("429") ||
          message.includes("503") ||
          message.includes("RESOURCE_EXHAUSTED") ||
          message.includes("UNAVAILABLE") ||
          message.toLowerCase().includes("overloaded") ||
          message.toLowerCase().includes("high demand")
        const waitMs = shouldBackoffMore
          ? delayMs * attempt * 2
          : delayMs * attempt
        await new Promise((r) => setTimeout(r, waitMs))
      }
    }
  }

  throw lastError
}
