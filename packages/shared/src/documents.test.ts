import { describe, expect, it } from 'vitest';
import { sniffDocumentType } from './documents';

describe('sniffDocumentType', () => {
  it('knows images and PDFs by their bytes, not their names', () => {
    expect(sniffDocumentType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
    expect(sniffDocumentType(new TextEncoder().encode('%PDF-1.7\n'))).toBe('application/pdf');
    expect(sniffDocumentType(new TextEncoder().encode('MZ executable'))).toBeNull();
  });
});
