import { Module } from '@nestjs/common';
import { UploadsModule } from '../uploads/uploads.module.js';
import { ProductsModule } from '../products/products.module.js';
import { SellersController } from './sellers.controller.js';
import { SellersService } from './sellers.service.js';

@Module({
  imports: [UploadsModule, ProductsModule],
  controllers: [SellersController],
  providers: [SellersService],
})
export class SellersModule {}
