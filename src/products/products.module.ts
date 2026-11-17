import { Module } from '@nestjs/common';
import { UploadsModule } from '../uploads/uploads.module.js';
import { ProductsService } from './products.service.js';
import { ProductsController } from './products.controller.js';
import { CategoriesController } from './categories.controller.js';

@Module({
  imports: [UploadsModule],
  controllers: [ProductsController, CategoriesController],
  providers: [ProductsService],
  exports: [ProductsService],
})
export class ProductsModule {}
