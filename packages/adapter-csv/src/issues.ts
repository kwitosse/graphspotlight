import type { CsvFailure, CsvIssue } from './types.js'

export class CsvIssues {
  private readonly issues: CsvIssue[] = []
  private truncated = false
  constructor(private readonly limit: number) {}

  get failed(): boolean {
    return this.issues.length > 0
  }

  add(issue: CsvIssue): void {
    if (this.issues.length < this.limit)
      this.issues.push(Object.freeze({ ...issue }))
    else this.truncated = true
  }

  include(failure: CsvFailure, table: 'nodes' | 'edges'): void {
    for (const issue of failure.issues) this.add({ ...issue, table })
    this.truncated ||= failure.issuesTruncated
  }

  failure(): CsvFailure {
    return Object.freeze({
      ok: false,
      issues: Object.freeze([...this.issues]),
      issuesTruncated: this.truncated
    })
  }
}
