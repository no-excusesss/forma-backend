import { Module } from '@nestjs/common';
import { CheckoutService } from './checkout.service.js';
import { PaystackService } from './paystack.service.js';
import { PaymentsController } from './payments.controller.js';
import { SellerOrderEmailService } from './seller-order-email.service.js';

@Module({
  controllers: [PaymentsController],
  providers: [CheckoutService, PaystackService, SellerOrderEmailService],
})
export class PaymentsModule {}
