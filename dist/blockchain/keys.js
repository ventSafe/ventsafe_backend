"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.generateKeyPair = generateKeyPair;
exports.computePublicKeyFingerprint = computePublicKeyFingerprint;
exports.deriveAnonymousId = deriveAnonymousId;
exports.createDID = createDID;
exports.verifyKeyPair = verifyKeyPair;
exports.isValidPublicKey = isValidPublicKey;
exports.isValidPrivateKey = isValidPrivateKey;
exports.aesEncrypt = aesEncrypt;
exports.aesDecrypt = aesDecrypt;
const ethers_1 = require("ethers");
const crypto_1 = __importDefault(require("crypto"));
const logger_1 = __importDefault(require("../utils/logger"));
const node_forge_1 = __importDefault(require("node-forge"));
// ─── Constants ────────────────────────────────────────────────────────────────
const DID_METHOD = "did:ventsafe";
// ─── Key Generation ───────────────────────────────────────────────────────────
/**
 * Generates an ECDSA secp256k1 key pair for anonymous identity using ethers.
 * Private key is NEVER stored server-side.
 */
function generateKeyPair() {
    logger_1.default.debug("Generating secp256k1 key pair");
    const wallet = ethers_1.ethers.Wallet.createRandom();
    const publicKey = wallet.publicKey;
    const privateKey = wallet.privateKey;
    const fingerprint = computePublicKeyFingerprint(publicKey);
    return { publicKey, privateKey, fingerprint };
}
/**
 * Computes SHA-256 fingerprint of a public key (used as stable identifier).
 */
function computePublicKeyFingerprint(publicKeyHex) {
    // Normalize by removing '0x' and lowercasing
    const normalized = publicKeyHex.replace(/^0x/i, "").toLowerCase();
    const hash = crypto_1.default.createHash("sha256").update(normalized).digest("hex");
    // Format as colons like SSH fingerprint: ab:cd:ef:...
    return hash.match(/.{2}/g).join(":");
}
/**
 * Derives a deterministic anonymous ID from the public key fingerprint.
 * This is safe to store — it's one-way.
 */
function deriveAnonymousId(publicKeyHex) {
    const fingerprint = computePublicKeyFingerprint(publicKeyHex);
    // Take first 32 hex chars of fingerprint (no colons) → format as UUID-like
    const hex = fingerprint.replace(/:/g, "").substring(0, 32);
    return `anon_${hex}`;
}
/**
 * Creates a W3C-compliant Decentralized Identifier (DID) from the public key.
 * Format: did:ventsafe:<fingerprint-short>
 */
function createDID(publicKeyHex) {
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
function verifyKeyPair(publicKeyHex, privateKeyHex) {
    try {
        const signingKey = new ethers_1.ethers.SigningKey(privateKeyHex);
        // HDNodeWallet stores the COMPRESSED public key (0x02/0x03, 68 chars).
        // ethers.Wallet.publicKey returns the UNCOMPRESSED key (0x04, 132 chars).
        // We must compare against compressedPublicKey so they match.
        const isValid = signingKey.compressedPublicKey.toLowerCase() ===
            publicKeyHex.toLowerCase();
        logger_1.default.debug("Key pair verification result", { isValid });
        return isValid;
    }
    catch (error) {
        logger_1.default.warn("Key pair verification failed", {
            error: error.message,
        });
        return false;
    }
}
/**
 * Validates that a hex string is a valid secp256k1 public key.
 */
function isValidPublicKey(hex) {
    try {
        if (!hex || !hex.startsWith("0x"))
            return false;
        // Ethers v6 compressed public key:   0x + 33 bytes = 68 chars
        // Ethers v6 uncompressed public key: 0x + 65 bytes = 132 chars
        return hex.length === 68 || hex.length === 132;
    }
    catch {
        return false;
    }
}
/**
 * Validates that a hex string is a valid secp256k1 private key.
 */
function isValidPrivateKey(hex) {
    try {
        return hex.startsWith("0x") && hex.length === 66;
    }
    catch {
        return false;
    }
}
// ─── Encryption (for client-side data) ───────────────────────────────────────
/**
 * AES-256-GCM encrypt — used for encrypting sensitive data at rest.
 */
function aesEncrypt(plaintext, key) {
    const iv = node_forge_1.default.random.getBytesSync(16);
    const cipher = node_forge_1.default.cipher.createCipher("AES-GCM", key);
    cipher.start({ iv });
    cipher.update(node_forge_1.default.util.createBuffer(plaintext, "utf8"));
    cipher.finish();
    const encrypted = cipher.output.bytes();
    const tag = cipher.mode.tag.bytes();
    // Encode as base64: iv + tag + ciphertext
    const combined = node_forge_1.default.util.encode64(iv + tag + encrypted);
    return combined;
}
/**
 * AES-256-GCM decrypt.
 */
function aesDecrypt(encryptedBase64, key) {
    const combined = node_forge_1.default.util.decode64(encryptedBase64);
    const iv = combined.slice(0, 16);
    const tag = node_forge_1.default.util.createBuffer(combined.slice(16, 32));
    const encrypted = combined.slice(32);
    const decipher = node_forge_1.default.cipher.createDecipher("AES-GCM", key);
    decipher.start({ iv, tag });
    decipher.update(node_forge_1.default.util.createBuffer(encrypted));
    const success = decipher.finish();
    if (!success) {
        throw new Error("AES decryption failed — data may be corrupted or tampered");
    }
    return decipher.output.toString();
}
//# sourceMappingURL=keys.js.map