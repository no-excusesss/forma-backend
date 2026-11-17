import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser, SessionAuthGuard } from '../auth/session-auth.guard.js';
import type { AuthenticatedUser } from '../auth/session-auth.guard.js';
import { ValidateDto } from '../common/validation.js';
import {
  CreateReviewDto,
  ReviewQueryDto,
  UpdateReviewDto,
} from './dto/review.dto.js';
import { ReviewsService } from './reviews.service.js';

@Controller()
export class ProductReviewsController {
  constructor(
    @Inject(ReviewsService) private readonly reviews: ReviewsService,
  ) {}
  @Post('products/:id/reviews')
  @UseGuards(SessionAuthGuard)
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ValidateDto(CreateReviewDto)) dto: CreateReviewDto,
  ) {
    return this.reviews.create('product', id, user.id, dto);
  }
  @Get('products/:id/reviews')
  list(
    @Param('id', ParseIntPipe) id: number,
    @Query(new ValidateDto(ReviewQueryDto)) query: ReviewQueryDto,
  ) {
    return this.reviews.list('product', id, query);
  }
  @Get('products/:id/ratings')
  async ratings(@Param('id', ParseIntPipe) id: number) {
    return (await this.reviews.list('product', id, new ReviewQueryDto()))
      .ratings;
  }
  @Get('product-reviews/:id')
  detail(@Param('id', ParseIntPipe) id: number) {
    return this.reviews.detail('product', id);
  }
  @Patch('product-reviews/:id')
  @UseGuards(SessionAuthGuard)
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ValidateDto(UpdateReviewDto)) dto: UpdateReviewDto,
  ) {
    return this.reviews.update('product', id, user.id, dto);
  }
  @Delete('product-reviews/:id')
  @UseGuards(SessionAuthGuard)
  remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.reviews.remove('product', id, user.id);
  }
}

@Controller()
export class SellerReviewsController {
  constructor(
    @Inject(ReviewsService) private readonly reviews: ReviewsService,
  ) {}
  @Post('sellers/:id/reviews')
  @UseGuards(SessionAuthGuard)
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ValidateDto(CreateReviewDto)) dto: CreateReviewDto,
  ) {
    return this.reviews.create('seller', id, user.id, dto);
  }
  @Get('sellers/:slug/reviews')
  list(
    @Param('slug') slug: string,
    @Query(new ValidateDto(ReviewQueryDto)) query: ReviewQueryDto,
  ) {
    return this.reviews.list('seller', slug, query);
  }
  @Get('sellers/:slug/ratings')
  async ratings(@Param('slug') slug: string) {
    return (await this.reviews.list('seller', slug, new ReviewQueryDto()))
      .ratings;
  }
  @Get('seller-reviews/:id')
  detail(@Param('id', ParseIntPipe) id: number) {
    return this.reviews.detail('seller', id);
  }
  @Patch('seller-reviews/:id')
  @UseGuards(SessionAuthGuard)
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ValidateDto(UpdateReviewDto)) dto: UpdateReviewDto,
  ) {
    return this.reviews.update('seller', id, user.id, dto);
  }
  @Delete('seller-reviews/:id')
  @UseGuards(SessionAuthGuard)
  remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.reviews.remove('seller', id, user.id);
  }
}

@Controller('users/me')
@UseGuards(SessionAuthGuard)
export class MyReviewsController {
  constructor(
    @Inject(ReviewsService) private readonly reviews: ReviewsService,
  ) {}
  @Get('product-reviews')
  products(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ValidateDto(ReviewQueryDto)) query: ReviewQueryDto,
  ) {
    return this.reviews.mine('product', user.id, query);
  }
  @Get('seller-reviews')
  sellers(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ValidateDto(ReviewQueryDto)) query: ReviewQueryDto,
  ) {
    return this.reviews.mine('seller', user.id, query);
  }
}
