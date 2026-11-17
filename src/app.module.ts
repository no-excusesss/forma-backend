import { Module } from '@nestjs/common';
import { createObserveModule } from '@nestjs/observe';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { UserModule } from './user/user.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { AuthModule } from './auth/auth.module.js';
import { SellersModule } from './sellers/sellers.module.js';
import { ProductsModule } from './products/products.module.js';
import { ReviewsModule } from './reviews/reviews.module.js';
import { PaymentsModule } from './payments/payments.module.js';

const observe = createObserveModule();
// Telemetry is optional. Placeholder credentials must not start a worker or
// send account/order traffic to an unconfigured external service.
export const ObserveInstrument =
  process.env.OBSERVE_APP_KEY && process.env.OBSERVE_APP_SECRET
    ? observe.ObserveInstrument
    : undefined;

@Module({
  imports: [
    PrismaModule,
    AuthModule,
    SellersModule,
    ProductsModule,
    ReviewsModule,
    PaymentsModule,
    ...(ObserveInstrument
      ? [
          observe.ObserveModule.forRoot({
            appKey: process.env.OBSERVE_APP_KEY!,
            appSecret: process.env.OBSERVE_APP_SECRET!,
            serviceId: 'backend-nestjs',
          }),
        ]
      : []),
    UserModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
