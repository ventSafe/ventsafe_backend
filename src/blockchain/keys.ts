import { ethers } from "ethers";
import crypto from "crypto";
import { KeyPair } from "../types";
import logger from "../utils/logger";
import forge from "node-forge";

// ─── Constants ────────────────────────────────────────────────────────────────

const DID_METHOD = "did:ventsafe";

// ─── Key Generation ───────────────────────────────────────────────────────────

/**
 * Generates an ECDSA secp256k1 key pair for anonymous identity using ethers.
 * Private key is NEVER stored server-side.
 */
export function generateKeyPair(): KeyPair {
  logger.debug("Generating secp256k1 key pair");

  const wallet = ethers.Wallet.createRandom();
  const publicKey = wallet.publicKey;
  const privateKey = wallet.privateKey;
  const fingerprint = computePublicKeyFingerprint(publicKey);

  return { publicKey, privateKey, fingerprint };
}

/**
 * Computes SHA-256 fingerprint of a public key (used as stable identifier).
 */
export function computePublicKeyFingerprint(publicKeyHex: string): string {
  // Normalize by removing '0x' and lowercasing
  const normalized = publicKeyHex.replace(/^0x/i, "").toLowerCase();

  const hash = crypto.createHash("sha256").update(normalized).digest("hex");
  // Format as colons like SSH fingerprint: ab:cd:ef:...
  return hash.match(/.{2}/g)!.join(":");
}

/**
 * Derives a deterministic anonymous ID from the public key fingerprint.
 * This is safe to store — it's one-way.
 */
export function deriveAnonymousId(publicKeyHex: string): string {
  const fingerprint = computePublicKeyFingerprint(publicKeyHex);
  // Take first 32 hex chars of fingerprint (no colons) → format as UUID-like
  const hex = fingerprint.replace(/:/g, "").substring(0, 32);
  return `anon_${hex}`;
}

/**
 * Creates a W3C-compliant Decentralized Identifier (DID) from the public key.
 * Format: did:ventsafe:<fingerprint-short>
 */
export function createDID(publicKeyHex: string): string {
  const fingerprint = computePublicKeyFingerprint(publicKeyHex);
  const shortId = fingerprint.replace(/:/g, "").substring(0, 24);
  return `${DID_METHOD}:${shortId}`;
}

// ─── Key Verification ─────────────────────────────────────────────────────────

/**
 * Verifies that a private key corresponds to a given public key.
 * Used during login.
 * Private key is used in memory only and immediately discarded.
 */
export function verifyKeyPair(
  publicKeyHex: string,
  privateKeyHex: string,
): boolean {
  try {
    const signingKey = new ethers.SigningKey(privateKeyHex);
    // HDNodeWallet stores the COMPRESSED public key (0x02/0x03, 68 chars).
    // ethers.Wallet.publicKey returns the UNCOMPRESSED key (0x04, 132 chars).
    // We must compare against compressedPublicKey so they match.
    const isValid =
      signingKey.compressedPublicKey.toLowerCase() ===
      publicKeyHex.toLowerCase();

    logger.debug("Key pair verification result", { isValid });
    return isValid;
  } catch (error) {
    logger.warn("Key pair verification failed", {
      error: (error as Error).message,
    });
    return false;
  }
}

/**
 * Validates that a hex string is a valid secp256k1 public key.
 */
export function isValidPublicKey(hex: string): boolean {
  try {
    if (!hex || !hex.startsWith("0x")) return false;
    // Ethers v6 compressed public key:   0x + 33 bytes = 68 chars
    // Ethers v6 uncompressed public key: 0x + 65 bytes = 132 chars
    return hex.length === 68 || hex.length === 132;
  } catch {
    return false;
  }
}

/**
 * Validates that a hex string is a valid secp256k1 private key.
 */
export function isValidPrivateKey(hex: string): boolean {
  try {
    return hex.startsWith("0x") && hex.length === 66;
  } catch {
    return false;
  }
}

// ─── Encryption (for client-side data) ───────────────────────────────────────

/**
 * AES-256-GCM encrypt — used for encrypting sensitive data at rest.
 */
export function aesEncrypt(plaintext: string, key: string): string {
  const iv = forge.random.getBytesSync(16);
  const cipher = forge.cipher.createCipher("AES-GCM", key);
  cipher.start({ iv });
  cipher.update(forge.util.createBuffer(plaintext, "utf8"));
  cipher.finish();

  const encrypted = cipher.output.bytes();
  const tag = cipher.mode.tag.bytes();

  // Encode as base64: iv + tag + ciphertext
  const combined = forge.util.encode64(iv + tag + encrypted);
  return combined;
}

/**
 * AES-256-GCM decrypt.
 */
export function aesDecrypt(encryptedBase64: string, key: string): string {
  const combined = forge.util.decode64(encryptedBase64);
  const iv = combined.slice(0, 16);
  const tag = forge.util.createBuffer(combined.slice(16, 32));
  const encrypted = combined.slice(32);

  const decipher = forge.cipher.createDecipher("AES-GCM", key);
  decipher.start({ iv, tag });
  decipher.update(forge.util.createBuffer(encrypted));
  const success = decipher.finish();

  if (!success) {
    throw new Error(
      "AES decryption failed — data may be corrupted or tampered",
    );
  }

  return decipher.output.toString();
}

