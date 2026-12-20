// Adapted from STS2 6a9e411. Keep quoted game text intact at the byte limit.
export function truncate(
  text: string,
  maxLines = 200,
  maxBytes = 48000,
  includeNotice = false,
): string {
  let out = text;
  const lines = out.split("\n");
  if (lines.length > maxLines)
    out = `${lines.slice(0, maxLines).join("\n")}\n... (${lines.length - maxLines} more lines truncated)`;
  const bytes = Buffer.from(out);
  if (bytes.length <= maxBytes) return out;
  const notice = `\n... (output truncated at ${maxBytes} bytes)`;
  let end = includeNotice ? maxBytes - Buffer.byteLength(notice) : maxBytes;
  while (end > 0 && (bytes[end] & 0xc0) === 0x80) end--;
  return bytes.subarray(0, end).toString() + notice;
}

export function truncateInspect(text: string, maxLines = 200): string {
  return truncate(text, maxLines, 48000, true);
}
