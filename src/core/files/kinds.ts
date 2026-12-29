/** What may be uploaded. Shared by the form and the server. SVG and HTML are out: they can carry scripts. */
export const MAX_FILE_SIZE = 10 * 1024 * 1024;

type Kind = { extensions: string[]; signature: (bytes: Uint8Array) => boolean; inline: boolean };
const startsWith =
  (...prefix: number[]) =>
  (bytes: Uint8Array) =>
    prefix.every((byte, index) => bytes[index] === byte);
const zip = startsWith(0x50, 0x4b, 0x03, 0x04);

export const FILE_KINDS: Record<string, Kind> = {
  'application/pdf': { extensions: ['pdf'], signature: startsWith(0x25, 0x50, 0x44, 0x46), inline: true },
  'image/png': { extensions: ['png'], signature: startsWith(0x89, 0x50, 0x4e, 0x47), inline: true },
  'image/jpeg': { extensions: ['jpg', 'jpeg'], signature: startsWith(0xff, 0xd8, 0xff), inline: true },
  'image/webp': {
    extensions: ['webp'],
    signature: (bytes) => startsWith(0x52, 0x49, 0x46, 0x46)(bytes) && startsWith(0x57, 0x45, 0x42, 0x50)(bytes.subarray(8)),
    inline: true
  },
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': { extensions: ['docx'], signature: zip, inline: false },
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': { extensions: ['xlsx'], signature: zip, inline: false }
};

export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
export const extensionOf = (name: string) => name.toLowerCase().split('.').at(-1) ?? '';
