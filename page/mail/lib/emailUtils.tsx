import { useState } from "react";

// ── RFC 2047 MIME encoded-word decoder ─────────────────────────────
// Decodes headers like: =?UTF-8?Q?Hello_World?= =?UTF-8?B?4oCi?=

export function decodeMimeHeader(input: string | null): string {
  if (!input || !input.includes("=?")) return input || "";

  let result = "";
  let pos = 0;
  let prevWasEncoded = false;

  while (pos < input.length) {
    const start = input.indexOf("=?", pos);
    if (start === -1) {
      result += input.slice(pos);
      break;
    }

    const before = input.slice(pos, start);
    // Per RFC 2047: whitespace between consecutive encoded words is ignored
    if (prevWasEncoded && before.trim() === "") {
      // skip inter-word whitespace
    } else {
      result += before;
    }

    // Parse =?charset?encoding?text?=
    const parsed = tryParseEncodedWord(input, start);
    if (parsed) {
      result += parsed.decoded;
      pos = parsed.end;
      prevWasEncoded = true;
    } else {
      result += "=?";
      pos = start + 2;
      prevWasEncoded = false;
    }
  }

  return result;
}

function tryParseEncodedWord(
  s: string,
  start: number
): { decoded: string; end: number } | null {
  const rest = s.slice(start + 2);

  // charset?encoding?text?=
  const q1 = rest.indexOf("?");
  if (q1 < 1) return null;
  const charset = rest.slice(0, q1);

  const q2 = rest.indexOf("?", q1 + 1);
  if (q2 < 0 || q2 !== q1 + 2) return null; // encoding must be 1 char
  const encoding = rest[q1 + 1];

  const endMarker = rest.indexOf("?=", q2 + 1);
  if (endMarker < 0) return null;
  const encoded = rest.slice(q2 + 1, endMarker);

  let bytes: number[];
  if (encoding === "Q" || encoding === "q") {
    bytes = decodeQ(encoded);
  } else if (encoding === "B" || encoding === "b") {
    bytes = decodeB64(encoded);
  } else {
    return null;
  }

  const decoded = decodeCharset(charset, bytes);
  return { decoded, end: start + 2 + endMarker + 2 };
}

function decodeQ(input: string): number[] {
  const out: number[] = [];
  let i = 0;
  while (i < input.length) {
    if (input[i] === "_") {
      out.push(0x20);
      i++;
    } else if (input[i] === "=" && i + 2 < input.length) {
      const hex = input.slice(i + 1, i + 3);
      const byte = parseInt(hex, 16);
      if (!isNaN(byte)) {
        out.push(byte);
        i += 3;
      } else {
        out.push(input.charCodeAt(i));
        i++;
      }
    } else {
      out.push(input.charCodeAt(i));
      i++;
    }
  }
  return out;
}

function decodeB64(input: string): number[] {
  try {
    const bin = atob(input);
    const out: number[] = [];
    for (let i = 0; i < bin.length; i++) {
      out.push(bin.charCodeAt(i));
    }
    return out;
  } catch {
    return Array.from(input).map((c) => c.charCodeAt(0));
  }
}

function decodeCharset(charset: string, bytes: number[]): string {
  const upper = charset.toUpperCase();
  if (
    upper === "UTF-8" ||
    upper === "UTF8" ||
    upper === "US-ASCII" ||
    upper === "ASCII"
  ) {
    return new TextDecoder("utf-8").decode(new Uint8Array(bytes));
  }
  if (
    upper === "ISO-8859-1" ||
    upper === "LATIN1" ||
    upper === "LATIN-1" ||
    upper === "WINDOWS-1252"
  ) {
    return new TextDecoder("windows-1252").decode(new Uint8Array(bytes));
  }
  // Try as label for TextDecoder
  try {
    return new TextDecoder(charset).decode(new Uint8Array(bytes));
  } catch {
    return new TextDecoder("utf-8").decode(new Uint8Array(bytes));
  }
}

// ── Address parsing ─────────────────────────────────────────────────

export function parseAddressArray(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [raw];
  } catch {
    return [raw];
  }
}

// ── Avatar colors (inline styles — Tailwind can't generate dynamic classes) ──

const AVATAR_PALETTE = [
  { bg: "rgba(59,130,246,0.15)", fg: "#60a5fa" },   // blue
  { bg: "rgba(139,92,246,0.15)", fg: "#a78bfa" },    // violet
  { bg: "rgba(244,63,94,0.15)", fg: "#fb7185" },     // rose
  { bg: "rgba(245,158,11,0.15)", fg: "#fbbf24" },    // amber
  { bg: "rgba(16,185,129,0.15)", fg: "#34d399" },    // emerald
  { bg: "rgba(6,182,212,0.15)", fg: "#22d3ee" },     // cyan
  { bg: "rgba(236,72,153,0.15)", fg: "#f472b6" },    // pink
  { bg: "rgba(99,102,241,0.15)", fg: "#818cf8" },    // indigo
  { bg: "rgba(249,115,22,0.15)", fg: "#fb923c" },    // orange
  { bg: "rgba(20,184,166,0.15)", fg: "#2dd4bf" },    // teal
];

export function getAvatarStyle(email: string | null): React.CSSProperties {
  let hash = 0;
  const key = email || "";
  for (let i = 0; i < key.length; i++) {
    hash = ((hash << 5) - hash + key.charCodeAt(i)) | 0;
  }
  const c = AVATAR_PALETTE[Math.abs(hash) % AVATAR_PALETTE.length];
  return { backgroundColor: c.bg, color: c.fg };
}

export function senderInitials(
  fromName: string | null,
  fromAddress: string | null
): string {
  const raw = fromName || fromAddress || "?";
  const name = decodeMimeHeader(raw);
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
  return name[0]?.toUpperCase() || "?";
}

export function senderName(
  fromName: string | null,
  fromAddress: string | null
): string {
  if (fromName) return decodeMimeHeader(fromName);
  if (fromAddress) {
    const at = fromAddress.indexOf("@");
    return at > 0 ? fromAddress.slice(0, at) : fromAddress;
  }
  return "Unknown";
}

// ── MD5 (for Gravatar URL generation — not for security) ──────────

export function md5hex(str: string): string {
  const bytes = new TextEncoder().encode(str);
  const bitLen = bytes.length * 8;
  const rem = bytes.length % 64;
  const padLen = rem < 56 ? 56 - rem : 120 - rem;
  const padded = new Uint8Array(bytes.length + padLen + 8);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 8, bitLen >>> 0, true);

  let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
  const S = [
    7,12,17,22,7,12,17,22,7,12,17,22,7,12,17,22,
    5,9,14,20,5,9,14,20,5,9,14,20,5,9,14,20,
    4,11,16,23,4,11,16,23,4,11,16,23,4,11,16,23,
    6,10,15,21,6,10,15,21,6,10,15,21,6,10,15,21,
  ];
  const K = new Uint32Array(64);
  for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000);

  for (let off = 0; off < padded.length; off += 64) {
    const M = new Uint32Array(16);
    for (let j = 0; j < 16; j++) M[j] = view.getUint32(off + j * 4, true);
    let A = a0, B = b0, C = c0, D = d0;
    for (let i = 0; i < 64; i++) {
      let F: number, g: number;
      if (i < 16)      { F = (B & C) | (~B & D);  g = i; }
      else if (i < 32) { F = (D & B) | (~D & C);  g = (5 * i + 1) % 16; }
      else if (i < 48) { F = B ^ C ^ D;            g = (3 * i + 5) % 16; }
      else              { F = C ^ (B | ~D);         g = (7 * i) % 16; }
      F = (F + A + K[i] + M[g]) | 0;
      A = D; D = C; C = B;
      B = (B + ((F << S[i]) | (F >>> (32 - S[i])))) | 0;
    }
    a0 = (a0 + A) | 0; b0 = (b0 + B) | 0; c0 = (c0 + C) | 0; d0 = (d0 + D) | 0;
  }

  const hex = (n: number) => {
    let s = "";
    for (let i = 0; i < 4; i++) s += ((n >>> (i * 8)) & 0xff).toString(16).padStart(2, "0");
    return s;
  };
  return hex(a0) + hex(b0) + hex(c0) + hex(d0);
}

// ── Gravatar ──────────────────────────────────────────────────────

const _failedGravatars = new Set<string>();

export function gravatarUrl(email: string | null, size = 80): string | null {
  if (!email) return null;
  const hash = md5hex(email.trim().toLowerCase());
  if (_failedGravatars.has(hash)) return null;
  return `https://www.gravatar.com/avatar/${hash}?s=${size}&d=404`;
}

// ── EmailAvatar — Gravatar image with initials fallback ───────────

export function EmailAvatar({
  email,
  name,
  className,
}: {
  email: string | null;
  name: string | null;
  className?: string;
}) {
  const [imgState, setImgState] = useState<"pending" | "loaded" | "failed">("pending");
  const hash = email ? md5hex(email.trim().toLowerCase()) : null;
  const cached = hash ? _failedGravatars.has(hash) : true;
  const url = hash && !cached
    ? `https://www.gravatar.com/avatar/${hash}?s=80&d=404`
    : null;
  const style = getAvatarStyle(email);
  const initials = senderInitials(name, email);
  const showImage = url && imgState === "loaded";

  return (
    <div
      className={`${className || ""} relative overflow-hidden`}
      style={showImage ? undefined : style}
    >
      {!showImage && initials}
      {url && imgState !== "failed" && (
        <img
          src={url}
          onLoad={() => setImgState("loaded")}
          onError={() => {
            if (hash) _failedGravatars.add(hash);
            setImgState("failed");
          }}
          className={`absolute inset-0 w-full h-full rounded-full object-cover ${
            imgState === "loaded" ? "" : "opacity-0"
          }`}
          alt=""
          loading="lazy"
        />
      )}
    </div>
  );
}
