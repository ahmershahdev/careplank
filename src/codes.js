import {
  createHmac,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  randomInt,
  sign,
  verify,
} from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

export const newCode = () => randomInt(1_000_000).toString().padStart(6, "0");

export function signingKey(database) {
  if (database === ":memory:") return generateKeyPairSync("ed25519").privateKey;
  const path = database + ".codes.pem";
  try {
    return createPrivateKey(readFileSync(path));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    const { privateKey } = generateKeyPairSync("ed25519");
    writeFileSync(path, privateKey.export({ type: "pkcs8", format: "pem" }), {
      flag: "wx",
      mode: 0o600,
    });
    return privateKey;
  }
}

// Sign a keyed digest so the public key alone cannot validate guesses of short codes.
export function codeProof(secret, privateKey = signingKey(":memory:")) {
  const publicKey = createPublicKey(privateKey);
  const digest = (context, code) =>
    createHmac("sha256", secret)
      .update(JSON.stringify([context, code]))
      .digest();
  return {
    seal: (context, code) =>
      sign(null, digest(context, code), privateKey).toString("hex"),
    matches: (context, code, proof) =>
      typeof code === "string" &&
      /^\d{6}$/.test(code) &&
      verify(null, digest(context, code), publicKey, Buffer.from(proof, "hex")),
  };
}
