// I report DSN contengono un blocco per destinatario e le intestazioni originali.
// Non dedurre il legame da oggetto, ordine, thread o testo libero.
export function rifiutiOrdine(mittente: string, raw: Buffer) {
  if (!/^mailer-daemon@[^\s@]+$/i.test(mittente)) return [];
  const mime = raw.subarray(0, 512 * 1024).toString("latin1").replace(/\r\n/g, "\n").replace(/\n[ \t]+/g, " ");
  const header = mime.split("\n\n", 1)[0];
  if (!/^Content-Type:\s*multipart\/report\b/im.test(header) || !/report-type\s*=\s*"?delivery-status\b/i.test(header)) return [];
  const boundary = /\bboundary\s*=\s*(?:"([^"]+)"|([^;\s]+))/i.exec(header);
  if (!boundary) return [];
  const ids = new Set<string>(), failed = new Set<string>();
  for (const part of mime.split("\n--" + (boundary[1] || boundary[2])).slice(1)) {
    const idx = part.indexOf("\n\n");
    if (idx < 0) continue;
    const h = part.slice(0, idx);
    let data = part.slice(idx + 2);
    if (/^Content-Transfer-Encoding:\s*base64/im.test(h)) {
      data = Buffer.from(data, "base64").toString("latin1").replace(/\r\n/g, "\n");
    }
    if (/^Content-Type:\s*message\/delivery-status\b/im.test(h)) {
      for (const block of data.split(/\n\n+/)) {
        const original = /^Original-Message-ID:\s*(<[^>\s]+>)/im.exec(block)?.[1];
        if (original) ids.add(original.toLowerCase());
        if (!/^Action:[ \t]*failed[ \t]*$/im.test(block) || !/^Status:[ \t]*5\.\d+\.\d+\b/im.test(block)) continue;
        const address = /^Final-Recipient:[ \t]*rfc822;[ \t]*<?([^<>\s]+@[^<>\s]+)/im.exec(block)?.[1];
        if (address) failed.add(address.toLowerCase());
      }
    } else if (/^Content-Type:\s*(message\/rfc822|text\/rfc822-headers)\b/im.test(h)) {
      const original = /^Message-ID:[ \t]*(<[^>\s]+>)/im.exec(data.split("\n\n", 1)[0])?.[1];
      if (original) ids.add(original.toLowerCase());
    }
  }
  const [messageId] = ids;
  if (ids.size !== 1 || !/^<[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}@[a-z\d.-]+>$/.test(messageId)) return [];
  return [...failed].map(destinatario => ({ messageId, destinatario }));
}
