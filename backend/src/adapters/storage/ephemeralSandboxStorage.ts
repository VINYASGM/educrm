import type { MediaStorageAdapter, StoredObject } from './storageTypes.js';

function buildMinimalPdf(label: string): Buffer {
  const safeLabel = label.replace(/[()\\]/g, '').slice(0, 80);
  const content = [
    '%PDF-1.4',
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 300 144] /Contents 4 0 R >> endobj',
    `4 0 obj << /Length ${safeLabel.length + 34} >> stream`,
    `BT /F1 12 Tf 24 72 Td (WATERMARKED: ${safeLabel}) Tj ET`,
    'endstream endobj',
    '%%EOF',
  ].join('\n');
  return Buffer.from(content, 'utf8');
}

function buildSilentWav(durationMs = 200): Buffer {
  const sampleRate = 8_000;
  const numSamples = Math.max(1, Math.floor((sampleRate * durationMs) / 1_000));
  const dataSize = numSamples * 2;
  const buffer = Buffer.alloc(44 + dataSize);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataSize, 40);
  return buffer;
}

export function createEphemeralSandboxStorage(): MediaStorageAdapter {
  const wav = buildSilentWav(200);
  return {
    async getDocument(storageKey: string): Promise<StoredObject> {
      return { contentType: 'application/pdf', data: buildMinimalPdf(storageKey) };
    },
    async getAudio(): Promise<StoredObject> {
      return { contentType: 'audio/wav', data: wav };
    },
  };
}
