import { generateRAGResponse } from "@/lib/rag-service"
import { prisma } from "@/lib/prisma"

async function main() {
  const question = "วิธีการสั่งซื้อสินค้า?"
  const response = await generateRAGResponse(question, [])
  console.log("Answer:", response.answer)
  console.log("Sources:", response.sources.map((s) => s.metadata?.source))
  console.log("Tokens Used:", response.tokensUsed)
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect())
