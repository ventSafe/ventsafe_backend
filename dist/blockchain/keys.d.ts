import { KeyPair } from "../types";
/**
 * Generates an RSA-2048 key pair for anonymous identity.
 * Private key is NEVER stored server-side.
 */
export declare function generateKeyPair(): KeyPair;
/**
 * Computes SHA-256 fingerprint of a public key (used as stable identifier).
 * Normalises the PEM before hashing — strips headers and all whitespace so
 * that copy-pasted keys with different line endings still produce the same
 * fingerprint as the original server-generated key.
 */
export declare function computePublicKeyFingerprint(publicKeyPem: string): string;
/**
 * Derives a deterministic anonymous ID from the public key fingerprint.
 * This is safe to store — it's one-way.
 */
export declare function deriveAnonymousId(publicKeyPem: string): string;
/**
 * Creates a W3C-compliant Decentralized Identifier (DID) from the public key.
 * Format: did:ventsafe:<fingerprint-short>
 */
export declare function createDID(publicKeyPem: string): string;
/**
 * Verifies that a private key corresponds to a given public key.
 * Used during login — we sign a challenge and verify it.
 * Private key is used in memory only and immediately discarded.
 */
export declare function verifyKeyPair(publicKeyPem: string, privateKeyPem: string): boolean;
/**
 * Validates that a PEM string is a valid RSA public key.
 */
export declare function isValidPublicKey(pem: string): boolean;
/**
 * Validates that a PEM string is a valid RSA private key.
 */
export declare function isValidPrivateKey(pem: string): boolean;
/**
 * AES-256-GCM encrypt — used for encrypting sensitive data at rest.
 */
export declare function aesEncrypt(plaintext: string, key: string): string;
/**
 * AES-256-GCM decrypt.
 */
export declare function aesDecrypt(encryptedBase64: string, key: string): string;
/**
 * Generates a deterministic anonymous Nigerian name based on public key fingerprint.
 * Same key always gets the same name.
 */
export declare function generateAnonymousName(gender: "male" | "female", publicKeyPem: string): string;
//# sourceMappingURL=keys.d.ts.map