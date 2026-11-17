import { Module } from '@nestjs/common';
import {
  MyReviewsController,
  ProductReviewsController,
  SellerReviewsController,
} from './reviews.controller.js';
import { ReviewsService } from './reviews.service.js';

@Module({
  controllers: [
    ProductReviewsController,
    SellerReviewsController,
    MyReviewsController,
  ],
  providers: [ReviewsService],
})
export class ReviewsModule {}
