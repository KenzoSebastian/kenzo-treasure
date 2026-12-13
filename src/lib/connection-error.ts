const CONNECTION_ERROR_CODES = new Set([
  "ENOTFOUND",
  "EAI_AGAIN",
  "ECONNREFUSED",
  "ECONNRESET",
  "ETIMEDOUT",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "EPIPE",
  "CONNECT_TIMEOUT",
  "CONNECTION_CLOSED",
  "CONNECTION_ENDED",
  "CONNECTION_DESTROYED",
]);

/** SQLSTATE PostgreSQL untuk pelanggaran constraint unik. */
const UNIQUE_VIOLATION = "23505";

/**
 * Kode error di sepanjang rantai `cause`. Drizzle membungkus error postgres.js di `cause`,
 * sehingga kode aslinya tidak ada di error terluar.
 */
function errorCodes(error: unknown): string[] {
  const codes: string[] = [];
  let current = error;
  for (let depth = 0; depth < 5 && current instanceof Error; depth++) {
    const code = (current as Error & { code?: unknown }).code;
    if (typeof code === "string") codes.push(code);
    current = current.cause;
  }
  return codes;
}

/** `true` bila server gagal menjangkau database, bukan karena datanya ditolak. */
export function isConnectionError(error: unknown): boolean {
  return errorCodes(error).some((code) => CONNECTION_ERROR_CODES.has(code));
}

/**
 * `true` bila database menolak baris karena melanggar constraint unik, misalnya dua
 * permintaan bersamaan yang sama-sama lolos cek "sudah ada" lalu menyisipkan baris yang sama.
 */
export function isUniqueViolation(error: unknown): boolean {
  return errorCodes(error).includes(UNIQUE_VIOLATION);
}
