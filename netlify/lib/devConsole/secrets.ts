// Secret-like content detection for proposals. Patterns ported from
// knowledge/security-engineer/examples/02-secret-scan/secret_scan.py. Unlike the repository scanner,
// there is NO placeholder exception here: a proposal containing any match is rejected.
export const SECRET_PATTERNS: ReadonlyArray<[string, RegExp]> = [
  ["anthropic_key", /sk-ant-[A-Za-z0-9_-]{20,}/],
  ["github_classic_pat", /ghp_[A-Za-z0-9]{36}/],
  ["github_fine_grained_pat", /github_pat_[A-Za-z0-9_]{60,}/],
  ["supabase_secret_key", /sb_secret_[A-Za-z0-9_-]{20,}/],
  ["private_key_block", /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/],
  ["jwt_like", /eyJ[A-Za-z0-9_-]{20,}\.eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}/],
];

/** Returns the names of the patterns found (never the matched text). */
export function findSecrets(text: string): string[] {
  return SECRET_PATTERNS.filter(([, rx]) => rx.test(text)).map(([name]) => name);
}
