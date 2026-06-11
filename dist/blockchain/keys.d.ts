import { KeyPair } from "../types";
/**
 * Generates an ECDSA secp256k1 key pair for anonymous identity using ethers.
 * Private key is NEVER stored server-side.
 */
export declare function generateKeyPair(): KeyPair;
/**
 * Computes SHA-256 fingerprint of a public key (used as stable identifier).
 */
export declare function computePublicKeyFingerprint(publicKeyHex: string): string;
/**
 * Derives a deterministic anonymous ID from the public key fingerprint.
 * This is safe to store — it's one-way.
 */
export declare function deriveAnonymousId(publicKeyHex: string): string;
/**
 * Creates a W3C-compliant Decentralized Identifier (DID) from the public key.
 * Format: did:ventsafe:<fingerprint-short>
 */
export declare function createDID(publicKeyHex: string): string;
/**
 * Verifies that a private key corresponds to a given public key.
 * Used during login.
 * Private key is used in memory only and immediately discarded.
 */
export declare function verifyKeyPair(publicKeyHex: string, privateKeyHex: string): boolean;
/**
 * Validates that a hex string is a valid secp256k1 public key.
 */
export declare function isValidPublicKey(hex: string): boolean;
/**
 * Validates that a hex string is a valid secp256k1 private key.
 */
export declare function isValidPrivateKey(hex: string): boolean;
/**
 * AES-256-GCM encrypt — used for encrypting sensitive data at rest.
 */
export declare function aesEncrypt(plaintext: string, key: string): string;
/**
 * AES-256-GCM decrypt.
 */
export declare function aesDecrypt(encryptedBase64: string, key: string): string;
//# sourceMappingURL=keys.d.ts.map