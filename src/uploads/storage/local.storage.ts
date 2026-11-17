import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { ImageStorage } from './storage.interface.js';

export function uploadDirectory() {
  return resolve(process.env.UPLOAD_DIR ?? 'uploads');
}

@Injectable()
export class LocalImageStorage extends ImageStorage {
  constructor() {
    super();
    if (process.env.UPLOAD_DRIVER && process.env.UPLOAD_DRIVER !== 'local') {
      throw new Error(
        'Only UPLOAD_DRIVER=local is configured. Register an ImageStorage provider before selecting a cloud driver.',
      );
    }
  }

  async save(image: Buffer) {
    const key = `${randomUUID()}.webp`;
    const base = (
      process.env.UPLOAD_PUBLIC_BASE_URL ??
      `${new URL(process.env.BETTER_AUTH_URL ?? process.env.RENDER_EXTERNAL_URL ?? 'http://localhost:3000').origin}/uploads`
    ).replace(/\/$/, '');
    const publicBase = new URL(base);
    if (!['http:', 'https:'].includes(publicBase.protocol))
      throw new Error('The upload public base must be an HTTP(S) URL.');
    await mkdir(uploadDirectory(), { recursive: true });
    const target = join(uploadDirectory(), key);
    try {
      await writeFile(target, image, { flag: 'wx' });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST')
        await unlink(target).catch(() => undefined);
      throw error;
    }
    return { key, url: `${base}/${key}` };
  }

  async remove(key: string) {
    if (!/^[0-9a-f-]{36}\.webp$/.test(key))
      throw new Error('Invalid managed image key.');
    try {
      await unlink(join(uploadDirectory(), key));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }
}
