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
exports.generateAnonymousName = generateAnonymousName;
const node_forge_1 = __importDefault(require("node-forge"));
const crypto_1 = __importDefault(require("crypto"));
const logger_1 = __importDefault(require("../utils/logger"));
// ─── Constants ────────────────────────────────────────────────────────────────
const KEY_SIZE = 2048; // RSA key size in bits
const DID_METHOD = "did:ventsafe";
// ─── Key Generation ───────────────────────────────────────────────────────────
/**
 * Generates an RSA-2048 key pair for anonymous identity.
 * Private key is NEVER stored server-side.
 */
function generateKeyPair() {
    logger_1.default.debug("Generating RSA-2048 key pair");
    const keypair = node_forge_1.default.pki.rsa.generateKeyPair({ bits: KEY_SIZE, e: 0x10001 });
    const publicKey = node_forge_1.default.pki.publicKeyToPem(keypair.publicKey);
    const privateKey = node_forge_1.default.pki.privateKeyToPem(keypair.privateKey);
    const fingerprint = computePublicKeyFingerprint(publicKey);
    return { publicKey, privateKey, fingerprint };
}
/**
 * Computes SHA-256 fingerprint of a public key (used as stable identifier).
 * Normalises the PEM before hashing — strips headers and all whitespace so
 * that copy-pasted keys with different line endings still produce the same
 * fingerprint as the original server-generated key.
 */
function computePublicKeyFingerprint(publicKeyPem) {
    // Strip PEM headers/footers and ALL whitespace — hash only the raw base64
    const normalized = publicKeyPem
        .replace(/-----BEGIN PUBLIC KEY-----/, "")
        .replace(/-----END PUBLIC KEY-----/, "")
        .replace(/\s+/g, "");
    const hash = crypto_1.default.createHash("sha256").update(normalized).digest("hex");
    // Format as colons like SSH fingerprint: ab:cd:ef:...
    return hash.match(/.{2}/g).join(":");
}
/**
 * Derives a deterministic anonymous ID from the public key fingerprint.
 * This is safe to store — it's one-way.
 */
function deriveAnonymousId(publicKeyPem) {
    const fingerprint = computePublicKeyFingerprint(publicKeyPem);
    // Take first 32 hex chars of fingerprint (no colons) → format as UUID-like
    const hex = fingerprint.replace(/:/g, "").substring(0, 32);
    return `anon_${hex}`;
}
/**
 * Creates a W3C-compliant Decentralized Identifier (DID) from the public key.
 * Format: did:ventsafe:<fingerprint-short>
 */
function createDID(publicKeyPem) {
    const fingerprint = computePublicKeyFingerprint(publicKeyPem);
    const shortId = fingerprint.replace(/:/g, "").substring(0, 24);
    return `${DID_METHOD}:${shortId}`;
}
// ─── Key Verification ─────────────────────────────────────────────────────────
/**
 * Verifies that a private key corresponds to a given public key.
 * Used during login — we sign a challenge and verify it.
 * Private key is used in memory only and immediately discarded.
 */
function verifyKeyPair(publicKeyPem, privateKeyPem) {
    try {
        // Parse both keys
        const publicKey = node_forge_1.default.pki.publicKeyFromPem(publicKeyPem);
        const privateKey = node_forge_1.default.pki.privateKeyFromPem(privateKeyPem);
        // Create a challenge string
        const challenge = `ventsafe-auth-${Date.now()}`;
        const md = node_forge_1.default.md.sha256.create();
        md.update(challenge, "utf8");
        // Sign with private key
        const signature = privateKey.sign(md);
        // Verify with public key
        const verifyMd = node_forge_1.default.md.sha256.create();
        verifyMd.update(challenge, "utf8");
        const isValid = publicKey.verify(verifyMd.digest().bytes(), signature);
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
 * Validates that a PEM string is a valid RSA public key.
 */
function isValidPublicKey(pem) {
    try {
        node_forge_1.default.pki.publicKeyFromPem(pem);
        return true;
    }
    catch {
        return false;
    }
}
/**
 * Validates that a PEM string is a valid RSA private key.
 */
function isValidPrivateKey(pem) {
    try {
        node_forge_1.default.pki.privateKeyFromPem(pem);
        return true;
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
// ─── Anonymous Name Generator ─────────────────────────────────────────────────
const MALE_NAMES = [
    "Emeka",
    "Chidi",
    "Tunde",
    "Kola",
    "Femi",
    "Bayo",
    "Seun",
    "Tobi",
    "Dele",
    "Wale",
    "Ade",
    "Gbenga",
    "Kunle",
    "Rotimi",
    "Lanre",
    "Biodun",
    "Ifeanyi",
    "Uche",
    "Obinna",
    "Chidera",
    "Nnamdi",
    "Ikenna",
    "Chukwu",
    "Aminu",
    "Ibrahim",
    "Musa",
    "Yusuf",
    "Abdullahi",
    "Suleiman",
    "Abubakar",
];
const FEMALE_NAMES = [
    "Adaeze",
    "Chisom",
    "Ngozi",
    "Amaka",
    "Ify",
    "Ifeoma",
    "Chiamaka",
    "Temi",
    "Bisi",
    "Yemi",
    "Sola",
    "Folake",
    "Ronke",
    "Funmi",
    "Shade",
    "Kemi",
    "Lola",
    "Toyin",
    "Dupe",
    "Nneka",
    "Obiageli",
    "Chinwe",
    "Fatima",
    "Aisha",
    "Zainab",
    "Hauwa",
    "Maryam",
    "Halima",
    "Ramatu",
];
/**
 * Generates a deterministic anonymous Nigerian name based on public key fingerprint.
 * Same key always gets the same name.
 */
function generateAnonymousName(gender, publicKeyPem) {
    const fingerprint = computePublicKeyFingerprint(publicKeyPem);
    const names = gender === "male" ? MALE_NAMES : FEMALE_NAMES;
    // Use fingerprint to deterministically pick a name
    const index = parseInt(fingerprint.replace(/:/g, "").substring(0, 4), 16) % names.length;
    return names[index];
}
//# sourceMappingURL=keys.js.map