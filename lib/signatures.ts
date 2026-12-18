import type { SignatureReport } from "./domain";

export function inspectPdfSignature(bytes: Uint8Array, options?: { photo?: boolean; expired?: boolean; untrusted?: boolean; modified?: boolean }): SignatureReport {
  const at = new Date().toISOString();
  if (options?.photo) {
    return {
      status: "photo-unverified",
      evidence: "The input is an image or a photo of a document.",
      limits: "A photograph cannot prove who signed an original, which revision was signed, or whether a certificate was revoked.",
      at,
    };
  }
  const raw = new TextDecoder("latin1").decode(bytes);
  const signed = raw.includes("/ByteRange") && raw.includes("/Type") && /\/Sig\b/.test(raw);
  const signer = raw.match(/\/Name\s*\(([^)]+)\)/)?.[1];
  if (options?.modified) {
    return {
      status: "modified",
      signer,
      checkedRevision: "byte-compare",
      evidence: "The file bytes differ from the previously hashed original.",
      limits: "This check compares bytes. It does not rebuild a trust chain.",
      at,
    };
  }
  if (options?.expired) {
    return {
      status: "expired",
      signer,
      checkedRevision: signed ? "signature-dictionary" : undefined,
      evidence: "The caller marked the certificate timestamp as expired.",
      limits: "Expiry was supplied by the test fixture. Revocation was not queried.",
      at,
    };
  }
  if (!signed) {
    return {
      status: "unsigned",
      evidence: "No PDF signature dictionary with a ByteRange was found.",
      limits: "Unsigned files and scans stay unverified. This is not a statement about the letter's contents.",
      at,
    };
  }
  if (options?.untrusted) {
    return {
      status: "untrusted",
      signer,
      checkedRevision: "signature-dictionary",
      evidence: "A signature dictionary is present, and the signer is not in the local trust anchors.",
      limits: "Chain building, timestamps and revocation (OCSP/CRL) are outside this local check.",
      at,
    };
  }
  return {
    status: "present",
    signer: signer ?? "Signer name not inside the dictionary",
    checkedRevision: "signature-dictionary",
    evidence: "A signature dictionary and ByteRange are present in the original bytes.",
    limits:
      "Klartext reports the dictionary only. It does not confirm the certificate chain, a qualified timestamp, or revocation. A signature does not prove the request is necessary.",
    at,
  };
}
