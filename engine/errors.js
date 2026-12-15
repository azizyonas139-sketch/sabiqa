export class QuotaError extends Error { constructor(m = "quota exceeded") { super(m); this.name = "QuotaError"; } }
export class SourceError extends Error { constructor(m) { super(m); this.name = "SourceError"; } }
