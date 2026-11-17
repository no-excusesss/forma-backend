import { Inject, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class UserService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  getUsers(name?: string) {
    return this.prisma.user.findMany({
      where: name ? { name: { contains: name, mode: 'insensitive' } } : {},
      orderBy: { id: 'asc' },
      select: { id: true, name: true },
    });
  }
}
