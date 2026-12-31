/**
 * The address of one record, for a link, a label or a QR code. It holds no title, only where the
 * record is, and opens nothing for people without access.
 */
export function addressOf(
  { circle }: { circle?: string | null },
  pluginId: string,
  id: string,
  origin = globalThis.location?.origin ?? '',
) {
  const space = circle ? `?in=${encodeURIComponent(circle)}` : '';
  return `${origin}/p/${pluginId}/item/${encodeURIComponent(id)}${space}`;
}
