import { Inject, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { createAuth } from './auth.js';

@Injectable()
export class AuthService {
  readonly auth: ReturnType<typeof createAuth>;

  constructor(@Inject(PrismaService) prisma: PrismaService) {
    this.auth = createAuth(prisma);
  }
}
