const MAX_FILES = 6;
const MAX_FILE_BYTES = 32 * 1024;
const MAX_TOTAL_BYTES = 64 * 1024;
const SAFE_PATH = /^agent-runtime\/(?:src|docs)\/[A-Za-z0-9._/-]+\.mjs$/;
const SECRET_PATTERNS = [
  /\bsk-(?:proj|svcacct)-[A-Za-z0-9_-]{20,}\b/i,
  /\bsk-[A-Za-z0-9]{32,}\b/i,
  /sk-ant-[A-Za-z0-9_-]{20,}/i,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bAIza[0-9A-Za-z_-]{30,}\b/,
  /\bxox[baprs]-[A-Za-z0-9-]{20,}\b/i,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/,
  /\b[A-Z0-9_-]*(?:api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|service[_-]?role[_-]?key|secret|password)\b\s*[:=]\s*(?:"[^"]{8,}"|'[^']{8,}'|[A-Za-z0-9_./+=-]{16,})/i,
  /gh[pousr]_[A-Za-z0-9]{20,}/i,
  /github_pat_[A-Za-z0-9_]{20,}/i,
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
  /\bBearer\s+[A-Za-z0-9._~+/-]{20,}/i,
];

function validateText(value, field, maxLength) {
  if (typeof value !== "string" || !value.trim() || value.length > maxLength) {
    throw new TypeError(`${field} must be non-empty text with at most ${maxLength} characters.`);
  }
  if (SECRET_PATTERNS.some((pattern) => pattern.test(value))) {
    throw new Error("Potential credential detected in proposal metadata; refusing to return it.");
  }
  return value.trim();
}

function validatePath(path) {
  if (typeof path !== "string" || path.length > 180 || path.includes("\\") ||
      path.split("/").some((part) => !part || part === "." || part === "..") ||
      !SAFE_PATH.test(path) ||
      path.split("/").some((part) => /^(?:\.env.*|.*(?:secrets?|credentials?|private[-_]?keys?).*)$/i.test(part.replace(/\.mjs$/i, ""))) ||
      path.endsWith(".test.mjs") && path.includes("/docs/")) {
    throw new TypeError("Proposed files must use normalized .mjs paths inside agent-runtime/src/ or agent-runtime/docs/.");
  }
  return path;
}

export function reviewChangeProposal({ title, summary, changes } = {}) {
  const safeTitle = validateText(title, "title", 100);
  const safeSummary = validateText(summary, "summary", 2_000);
  if (!Array.isArray(changes) || changes.length < 1 || changes.length > MAX_FILES) {
    throw new RangeError("A proposal must contain between 1 and 6 files.");
  }

  const paths = new Set();
  let totalBytes = 0;
  const files = [];
  const warnings = [];

  for (const [index, change] of changes.entries()) {
    if (!change || typeof change !== "object" || Array.isArray(change) ||
        Object.keys(change).some((key) => !["path", "content"].includes(key)) ||
        Object.keys(change).length !== 2) {
      throw new TypeError(`File ${index + 1} must contain only path and content.`);
    }
    const path = validatePath(change.path);
    if (paths.has(path)) throw new TypeError("A proposal cannot contain duplicate file paths.");
    paths.add(path);
    if (typeof change.content !== "string" || !change.content.trim()) {
      throw new TypeError(`File ${index + 1} must contain non-empty text.`);
    }
    const bytes = Buffer.byteLength(change.content, "utf8");
    if (bytes > MAX_FILE_BYTES) throw new RangeError("Each proposed file is limited to 32 KiB.");
    totalBytes += bytes;
    if (totalBytes > MAX_TOTAL_BYTES) throw new RangeError("The complete proposal is limited to 64 KiB.");
    if (SECRET_PATTERNS.some((pattern) => pattern.test(change.content))) {
      throw new Error("Potential credential detected; proposal rejected without echoing file contents.");
    }
    if (/\b(?:eval\s*\(|new\s+Function\s*\(|child_process|execSync\s*\(|spawnSync\s*\()/i.test(change.content)) {
      warnings.push(`${path}: contém construção de execução dinâmica ou subprocesso e exige revisão de segurança.`);
    }
    if (/\b(?:process\.env|localStorage|document\.cookie)\b/.test(change.content)) {
      warnings.push(`${path}: acessa configuração ou armazenamento sensível e exige revisão de segurança.`);
    }
    files.push({ path, bytes });
  }

  const sourceFiles = files.filter((file) => file.path.startsWith("agent-runtime/src/") && !file.path.endsWith(".test.mjs"));
  const testFiles = new Set(files.filter((file) => file.path.startsWith("agent-runtime/src/") && file.path.endsWith(".test.mjs")).map((file) => file.path));
  const sourceWithoutTests = sourceFiles
    .filter((file) => !testFiles.has(file.path.replace(/\.mjs$/, ".test.mjs")))
    .map((file) => file.path);
  if (sourceWithoutTests.length) {
    warnings.push("Arquivos de implementação sem teste correspondente nesta proposta: " + sourceWithoutTests.join(", "));
  }
  if (warnings.length === 0 && sourceFiles.length > 0) {
    warnings.push("A proposta inclui testes correspondentes; a execução real da suíte ainda é obrigatória antes de qualquer PR.");
  }

  return Object.freeze({
    status: "review_required",
    title: safeTitle,
    summary: safeSummary,
    fileCount: files.length,
    totalBytes,
    files,
    warnings,
    readyForHumanReview: true,
    writesPerformed: false,
    approvalRequiredForWrites: true,
  });
}
