/** Accidental-edit guard for the exact RMP-derived registry reviewed for v1.0.0.
 * This checksum is not a security signature or protection against an attacker
 * able to alter application code. An intentional rule change requires a new
 * RMP review, a new version and regeneration of this reviewed fingerprint.
 */
const REVIEWED_FINGERPRINT = '16f49a3cf27ac2db';
export function registryFingerprint(value: unknown): string {
  let hash = 0xcbf29ce484222325n;
  for (const byte of new TextEncoder().encode(JSON.stringify(value))) {
    hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * 0x100000001b3n);
  }
  return hash.toString(16).padStart(16, '0');
}
export function assertReviewedRegistry(value: unknown): void {
  if (registryFingerprint(value) !== REVIEWED_FINGERPRINT) {
    throw new Error('清洗規則登錄與已審核的來源流程不符，已停止處理；請重新萃取並審核規則。');
  }
}
