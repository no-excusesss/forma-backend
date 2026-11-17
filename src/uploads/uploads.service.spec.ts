import { vi } from 'vitest';
import sharp from 'sharp';
import { UploadsService } from './uploads.service.js';
import { MAX_IMAGE_BYTES } from './upload.options.js';

describe('UploadsService', () => {
  const storage = { save: vi.fn(), remove: vi.fn() };
  let service: UploadsService;
  let png: Buffer;
  const file = (buffer: Buffer, mimetype = 'image/png') =>
    ({
      buffer,
      size: buffer.length,
      mimetype,
      originalname: '../../unsafe.png',
    }) as Express.Multer.File;

  beforeAll(async () => {
    png = await sharp({
      create: { width: 4, height: 4, channels: 3, background: 'red' },
    })
      .png()
      .toBuffer();
  });
  beforeEach(() => {
    vi.resetAllMocks();
    storage.save.mockResolvedValue({
      key: 'key.webp',
      url: '/uploads/key.webp',
    });
    storage.remove.mockResolvedValue(undefined);
    service = new UploadsService(storage);
  });

  it('decodes and re-encodes accepted images as WebP before storing', async () => {
    await service.save(file(png));
    const metadata = await sharp(storage.save.mock.calls[0][0]).metadata();
    expect(metadata.format).toBe('webp');
    expect(metadata.exif).toBeUndefined();
  });

  it('rejects MIME spoofing, arbitrary bytes, SVG, missing files, and oversized data', async () => {
    for (const invalid of [
      file(png, 'image/jpeg'),
      file(Buffer.from('not an image')),
      file(Buffer.from('<svg/>'), 'image/svg+xml'),
      file(Buffer.alloc(MAX_IMAGE_BYTES + 1)),
      undefined,
    ]) {
      await expect(service.save(invalid)).rejects.toThrow();
    }
    expect(storage.save).not.toHaveBeenCalled();
  });

  it('removes previously saved images when a later upload in the batch fails', async () => {
    await expect(
      service.saveMany([file(png), file(Buffer.from('invalid'))]),
    ).rejects.toThrow();
    expect(storage.remove).toHaveBeenCalledWith('key.webp');
  });

  it('returns a controlled error when the storage backend fails', async () => {
    storage.save.mockRejectedValue(new Error('private storage credentials'));
    await expect(service.save(file(png))).rejects.toThrow(
      'Image storage is unavailable. Please retry.',
    );
  });
});
