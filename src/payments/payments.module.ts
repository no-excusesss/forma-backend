import { Module } from '@nestjs/common';
import { CheckoutService } from './checkout.service.js';
import { PaystackService } from './paystack.service.js';
import { PaymentsController } from './payments.controller.js';

@Module({
  controllers: [PaymentsController],
  providers: [CheckoutService, PaystackService],
})
export class PaymentsModule {}
