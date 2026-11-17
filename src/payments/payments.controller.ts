import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Inject,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { CurrentUser, SessionAuthGuard } from '../auth/session-auth.guard.js';
import type { AuthenticatedUser } from '../auth/session-auth.guard.js';
import { ValidateDto } from '../common/validation.js';
import { CheckoutDto, QuoteDto } from './checkout.dto.js';
import { CheckoutService } from './checkout.service.js';

@Controller()
export class PaymentsController {
  constructor(
    @Inject(CheckoutService) private readonly checkout: CheckoutService,
  ) {}

  @Get('payments/config') config() {
    return this.checkout.config();
  }

  @Post('checkout/quote')
  @HttpCode(200)
  @UseGuards(SessionAuthGuard)
  quote(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ValidateDto(QuoteDto)) dto: QuoteDto,
  ) {
    return this.checkout.quote(user.id, dto.items);
  }

  @Post('checkout')
  @UseGuards(SessionAuthGuard)
  start(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ValidateDto(CheckoutDto)) dto: CheckoutDto,
  ) {
    return this.checkout.checkout(user.id, dto);
  }

  @Get('orders')
  @UseGuards(SessionAuthGuard)
  orders(@CurrentUser() user: AuthenticatedUser) {
    return this.checkout.list(user.id);
  }

  @Get('orders/:id')
  @UseGuards(SessionAuthGuard)
  order(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.checkout.get(user.id, id);
  }

  @Get('seller/orders')
  @UseGuards(SessionAuthGuard)
  sellerOrders(@CurrentUser() user: AuthenticatedUser) {
    return this.checkout.list(user.id, true);
  }

  @Post('payments/:reference/verify')
  @HttpCode(200)
  @UseGuards(SessionAuthGuard)
  verify(
    @CurrentUser() user: AuthenticatedUser,
    @Param('reference') reference: string,
  ) {
    return this.checkout.verifyForUser(user.id, reference);
  }

  @Post('payments/paystack/webhook')
  @HttpCode(200)
  webhook(
    @Req() req: Request & { rawBody?: Buffer },
    @Headers('paystack-signature') signature?: string,
    @Headers('x-paystack-signature') legacySignature?: string,
  ) {
    return this.checkout.webhook(
      req.rawBody ?? Buffer.alloc(0),
      signature,
      legacySignature,
    );
  }
}
