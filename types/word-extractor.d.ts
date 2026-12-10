declare module "word-extractor" {
  class ExtractedDocument {
    getBody(): string
    getHeaders(options?: { includeFooters?: boolean }): string
    getFooters(): string
    getFootnotes(): string
    getEndnotes(): string
    getAnnotations(): string
  }

  export default class WordExtractor {
    extract(filePath: string | Buffer): Promise<ExtractedDocument>
  }
}
