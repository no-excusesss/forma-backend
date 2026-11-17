import type { NestExpressApplication } from '@nestjs/platform-express';
import type { ExpressAdapter } from '@nestjs/platform-express';
import { toNodeHandler } from 'better-auth/node';
import { AuthService } from './auth/auth.service.js';
import { getTrustedOrigins } from './auth/auth.js';
import { DatabaseExceptionFilter } from './common/database-exception.filter.js';
import { uploadDirectory } from './uploads/storage/local.storage.js';

export function configureApp(app: NestExpressApplication) {
  app.enableCors({ origin: getTrustedOrigins(), credentials: true });
  app.useGlobalFilters(new DatabaseExceptionFilter());
  app.useStaticAssets(uploadDirectory(), {
    prefix: '/uploads/',
    index: false,
    dotfiles: 'deny',
    setHeaders: (response) => {
      response.setHeader('X-Content-Type-Options', 'nosniff');
    },
  });

  // Better Auth must receive the request stream before JSON body parsing.
  app
    .getHttpAdapter()
    .getInstance()
    .all('/api/auth/{*path}', toNodeHandler(app.get(AuthService).auth));

  // Preserve the bytes used to verify Paystack's signature. Better Auth above
  // still receives its untouched request stream first.
  const adapter = app.getHttpAdapter() as ExpressAdapter;
  adapter.useBodyParser('json', true, { limit: '1mb' });
  app.useBodyParser('urlencoded', { extended: true });
}
