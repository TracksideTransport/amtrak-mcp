/**
 * Opens the `maps.amtrak.com` ciphertext envelope.
 *
 * The public map script appends an 88-character base64 key blob to the body.
 * Both parts are AES-128-CBC. The key is PBKDF2-HMAC-SHA1 (1000 iterations,
 * 16 bytes, salt `9a3686ac`) and the IV is the fixed maps value. The blob is
 * decrypted with the public maps key; the text before `|` decrypts the body.
 *
 * That envelope was documented by Piero Maddaleni (piemadd) and by
 * TracksideTransport/Amtrak-GTFS-RT (AGPL-3.0). This file is an independent
 * implementation and does not copy their source.
 * https://github.com/TracksideTransport/Amtrak-GTFS-RT
 */

import { createDecipheriv, pbkdf2Sync } from "node:crypto";
import { AmtrakError } from "./errors.js";

const SALT = Buffer.from("9a3686ac", "hex");
const IV = Buffer.from("c6eb2f7f5c4740c1a2f708fefd947d39", "hex");
const PUBLIC_KEY = Buffer.from("69af143c-e8cf-47f8-bf09-fc1f61e5cc33");
const KEY_BLOB_LENGTH = 88;

/**
 * Derives the 16-byte AES key the map feed uses for `password`.
 *
 * @param password - Public maps key, or the private key recovered from the blob.
 * @returns The raw AES-128 key.
 */
function deriveKey(password: Buffer): Buffer {
  return pbkdf2Sync(password, SALT, 1000, 16, "sha1");
}

/**
 * Decrypts one AES-128-CBC blob and removes PKCS#7 padding.
 *
 * @param ciphertext - Raw ciphertext, a multiple of the block size.
 * @param password - Password passed to {@link deriveKey}.
 * @returns Plain bytes.
 * @throws {@link AmtrakError} when the key or padding is wrong.
 */
function decryptBlock(ciphertext: Buffer, password: Buffer): Buffer {
  try {
    const decipher = createDecipheriv("aes-128-cbc", deriveKey(password), IV);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } catch {
    throw new AmtrakError("Amtrak map payload did not decrypt.");
  }
}

/**
 * Returns the UTF-8 JSON text inside one maps response body.
 *
 * @param data - Raw `text/plain` body from `getTrainsData` or `trainStations`.
 * @returns Decrypted JSON text.
 * @throws {@link AmtrakError} when the body is too short or is not the envelope.
 */
export function decryptMapPayload(data: string): string {
  const text = data.replace(/\s+/g, "");
  if (text.length <= KEY_BLOB_LENGTH) {
    throw new AmtrakError("Amtrak map payload is too short to decrypt.");
  }
  const body = text.slice(0, -KEY_BLOB_LENGTH);
  const encryptedKey = text.slice(-KEY_BLOB_LENGTH);
  let keyPlain: string;
  try {
    keyPlain = decryptBlock(Buffer.from(encryptedKey, "base64"), PUBLIC_KEY).toString("utf8");
  } catch (error) {
    if (error instanceof AmtrakError) throw error;
    throw new AmtrakError("Amtrak map payload did not decrypt.");
  }
  const privateKey = keyPlain.split("|", 1)[0];
  if (!privateKey) throw new AmtrakError("Amtrak map payload did not decrypt.");
  return decryptBlock(Buffer.from(body, "base64"), Buffer.from(privateKey)).toString("utf8");
}
