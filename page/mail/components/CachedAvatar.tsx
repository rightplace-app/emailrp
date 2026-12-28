import { useState, useEffect } from "react";
import { invoke } from "../lib/host";
import { md5hex } from "../lib/emailUtils";
import { getAvatarStyle, senderInitials } from "../lib/emailUtils";

interface AvatarResult {
  exists: boolean;
  path: string | null;
  cached: boolean;
}

interface CachedEntry {
  exists: boolean;
  assetUrl: string | null;
}

// Module-level session cache — avoids repeated IPC for same hash
const memCache = new Map<string, CachedEntry>();
// Inflight dedup — prevents parallel fetches for same hash
const inflight = new Map<string, Promise<CachedEntry>>();

async function fetchAvatar(emailHash: string, size: number): Promise<CachedEntry> {
  const cached = memCache.get(emailHash);
  if (cached) return cached;

  const existing = inflight.get(emailHash);
  if (existing) return existing;

  const promise = (async () => {
    try {
      const result = await invoke<AvatarResult>("cmd_fetch_gravatar", {
        emailHash,
        size,
      });
      // The lowest class has no avatar lookup (`cmd_fetch_gravatar` answers null): initials.
      const entry: CachedEntry = { exists: Boolean(result?.exists), assetUrl: null };
      memCache.set(emailHash, entry);
      return entry;
    } finally {
      inflight.delete(emailHash);
    }
  })();

  inflight.set(emailHash, promise);
  return promise;
}

interface CachedAvatarProps {
  email: string | null;
  name: string | null;
  size?: number;
  className?: string;
}

export function CachedAvatar({ email, name, size = 24, className }: CachedAvatarProps) {
  const [entry, setEntry] = useState<CachedEntry | null>(() => {
    if (!email) return null;
    const hash = md5hex(email.trim().toLowerCase());
    return memCache.get(hash) ?? null;
  });

  useEffect(() => {
    if (!email) {
      setEntry(null);
      return;
    }
    const hash = md5hex(email.trim().toLowerCase());
    const cached = memCache.get(hash);
    if (cached) {
      setEntry(cached);
      return;
    }
    let cancelled = false;
    fetchAvatar(hash, size).then((e) => {
      if (!cancelled) setEntry(e);
    });
    return () => { cancelled = true; };
  }, [email, size]);

  const initials = senderInitials(name, email);
  const style = getAvatarStyle(email);
  // A person is a square with round corners, never a circle: that is an agent.
  const borderRadius = Math.min(10, Math.round(size * 0.22));

  if (entry?.assetUrl) {
    return (
      <img
        src={entry.assetUrl}
        alt={initials}
        className={`comp-cached-avatar shrink-0 object-cover ${className ?? ""}`}
        style={{ width: size, height: size, borderRadius }}
      />
    );
  }

  return (
    <div
      className={`comp-cached-avatar comp-cached-avatar--initials shrink-0 flex items-center justify-center font-medium select-none ${className ?? ""}`}
      style={{ ...style, width: size, height: size, borderRadius, fontSize: size * 0.42 }}
    >
      {initials}
    </div>
  );
}
