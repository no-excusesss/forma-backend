import { Global, Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.js';
import { AuthService } from './auth.service.js';
import { AdminGuard, SessionAuthGuard } from './session-auth.guard.js';

@Global()
@Module({
  imports: [PrismaModule],
  providers: [AuthService, SessionAuthGuard, AdminGuard],
  exports: [AuthService, SessionAuthGuard, AdminGuard],
})
export class AuthModule {}
