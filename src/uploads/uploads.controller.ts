import {
  Controller,
  Get,
  Headers,
  Inject,
  NotFoundException,
  Param,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { PrismaService } from '../prisma/prisma.service.js';

@Controller('uploads')
export class UploadsController {
  constructor(@Inject(PrismaService) private readonly db: PrismaService) {}
  @Get(':key')
  async image(
    @Param('key') key: string,
    @Headers('if-none-match') etag: string | undefined,
    @Res() response: Response,
  ) {
    if (!/^[0-9a-f-]{36}\.webp$/.test(key))
      throw new NotFoundException('Image not found.');
    const image = await this.db.uploadedImage.findUnique({ where: { key } });
    if (!image) throw new NotFoundException('Image not found.');
    response.setHeader('Content-Type', 'image/webp');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    response.setHeader('ETag', `"${key}"`);
    if (etag === `"${key}"`) return response.status(304).end();
    return response.send(Buffer.from(image.data));
  }
}
