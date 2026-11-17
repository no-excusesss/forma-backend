import { Inject, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { ImageStorage } from './storage.interface.js';
import { PrismaService } from '../../prisma/prisma.service.js';

export function uploadDirectory() {
  return resolve(process.env.UPLOAD_DIR ?? 'uploads');
}

@Injectable()
export class LocalImageStorage extends ImageStorage {
  constructor(@Inject(PrismaService) private readonly db: PrismaService) {
    super();
    if (
      process.env.UPLOAD_DRIVER &&
      !['local', 'database'].includes(process.env.UPLOAD_DRIVER)
    ) {
      throw new Error(
        'Use UPLOAD_DRIVER=local or database for durable image storage.',
      );
    }
  }

  async save(image: Buffer) {
    const key = `${randomUUID()}.webp`;
    const base = (
      (process.env.RENDER_EXTERNAL_URL
        ? `${new URL(process.env.RENDER_EXTERNAL_URL).origin}/uploads`
        : undefined) ??
      process.env.UPLOAD_PUBLIC_BASE_URL ??
      `${new URL(process.env.BETTER_AUTH_URL ?? process.env.RENDER_EXTERNAL_URL ?? 'http://localhost:3000').origin}/uploads`
    ).replace(/\/$/, '');
    const publicBase = new URL(base);
    if (!['http:', 'https:'].includes(publicBase.protocol))
      throw new Error('The upload public base must be an HTTP(S) URL.');
    // The database is durable on free Render; the local file is only a cache.
    await this.db.uploadedImage.create({
      data: { key, data: new Uint8Array(image) },
    });
    const target = join(uploadDirectory(), key);
    try {
      await mkdir(uploadDirectory(), { recursive: true });
      await writeFile(target, image, { flag: 'wx' });
    } catch {
      /* The public image endpoint can serve the durable database copy. */
    }
    return { key, url: `${base}/${key}` };
  }

  async remove(key: string) {
    if (!/^[0-9a-f-]{36}\.webp$/.test(key))
      throw new Error('Invalid managed image key.');
    // Receipts keep their original product photo after a seller replaces it.
    if (
      await this.db.orderItem.count({
        where: { imageUrl: { endsWith: `/uploads/${key}` } },
      })
    )
      return;
    await this.db.uploadedImage.deleteMany({ where: { key } });
    try {
      await unlink(join(uploadDirectory(), key));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }
}
