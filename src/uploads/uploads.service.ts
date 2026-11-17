import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import sharp from 'sharp';
import { ImageStorage } from './storage/storage.interface.js';
import type { StoredImage } from './storage/storage.interface.js';
import { MAX_IMAGE_BYTES, MAX_PRODUCT_IMAGES } from './upload.options.js';

@Injectable()
export class UploadsService {
  private readonly logger = new Logger(UploadsService.name);
  constructor(@Inject(ImageStorage) private readonly storage: ImageStorage) {}

  async save(file?: Express.Multer.File): Promise<StoredImage> {
    if (!file?.buffer?.length)
      throw new BadRequestException('An image file is required.');
    if (file.size > MAX_IMAGE_BYTES || file.buffer.length > MAX_IMAGE_BYTES)
      throw new BadRequestException('Maximum image size is 5 MiB.');
    const mimeToFormat: Record<string, string> = {
      'image/jpeg': 'jpeg',
      'image/png': 'png',
      'image/webp': 'webp',
    };
    let image: Buffer;
    try {
      const input = sharp(file.buffer, {
        limitInputPixels: 16_000_000,
        animated: false,
      });
      const metadata = await input.metadata();
      if (
        !mimeToFormat[file.mimetype] ||
        metadata.format !== mimeToFormat[file.mimetype] ||
        (metadata.pages ?? 1) > 1
      ) {
        throw new Error('Image content does not match its MIME type.');
      }
      // Decode and re-encode to strip metadata and avoid serving uploaded payloads.
      image = await input
        .rotate()
        .resize({
          width: 2048,
          height: 2048,
          fit: 'inside',
          withoutEnlargement: true,
        })
        .webp({ quality: 85 })
        .toBuffer();
    } catch {
      throw new BadRequestException(
        'Invalid, animated, oversized, or mismatched image content.',
      );
    }
    try {
      return await this.storage.save(image);
    } catch {
      throw new ServiceUnavailableException(
        'Image storage is unavailable. Please retry.',
      );
    }
  }

  async saveMany(files: Express.Multer.File[] = []) {
    if (files.length > MAX_PRODUCT_IMAGES)
      throw new BadRequestException(
        `A batch can have at most ${MAX_PRODUCT_IMAGES} images.`,
      );
    const uploaded: StoredImage[] = [];
    try {
      for (const file of files) uploaded.push(await this.save(file));
      return uploaded;
    } catch (error) {
      await this.cleanup(uploaded.map((image) => image.key));
      throw error;
    }
  }

  async cleanup(keys: (string | null | undefined)[]) {
    for (const key of keys) {
      if (!key) continue;
      try {
        await this.storage.remove(key);
      } catch {
        this.logger.warn(
          `Image cleanup failed for ${key}; retry cleanup from storage logs.`,
        );
      }
    }
  }
}
