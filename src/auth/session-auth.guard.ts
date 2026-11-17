import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
  createParamDecorator,
} from '@nestjs/common';
import { fromNodeHeaders } from 'better-auth/node';
import type { Request } from 'express';
import { AuthService } from './auth.service.js';
import { getTrustedOrigins } from './auth.js';
import { PrismaService } from '../prisma/prisma.service.js';

export type AuthenticatedUser = { id: number };
type AuthenticatedRequest = Request & { authenticatedUser?: AuthenticatedUser };

@Injectable()
export class SessionAuthGuard implements CanActivate {
  constructor(@Inject(AuthService) private readonly auth: AuthService) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const session = await this.auth.auth.api.getSession({
      headers: fromNodeHeaders(request.headers),
    });
    const id = Number(session?.user.id);
    if (!session || !Number.isSafeInteger(id) || id < 1)
      throw new UnauthorizedException('Sign in to access this endpoint.');
    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method)) {
      if (
        !request.headers.origin ||
        !getTrustedOrigins().includes(request.headers.origin)
      ) {
        throw new ForbiddenException(
          'A trusted Origin header is required for authenticated changes.',
        );
      }
    }
    request.authenticatedUser = { id };
    return true;
  }
}

export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthenticatedUser => {
    const user = context
      .switchToHttp()
      .getRequest<AuthenticatedRequest>().authenticatedUser;
    if (!user) throw new UnauthorizedException();
    return user;
  },
);

@Injectable()
export class AdminGuard implements CanActivate {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext) {
    const user = context
      .switchToHttp()
      .getRequest<AuthenticatedRequest>().authenticatedUser;
    if (!user) throw new UnauthorizedException();
    const account = await this.prisma.user.findUnique({
      where: { id: user.id },
      select: { role: true },
    });
    if (account?.role !== 'ADMIN')
      throw new ForbiddenException('Administrator access is required.');
    return true;
  }
}
