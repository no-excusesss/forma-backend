import { PartialType } from '@nestjs/mapped-types';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  Optional,
  PaginationDto,
  Trim,
  ToInteger,
} from '../../common/validation.js';

export class CreateReviewDto {
  @IsInt() @Min(1) @Max(5) rating: number;
  @IsOptional() @Trim() @IsString() @MaxLength(200) title?: string | null;
  @Trim() @IsString() @Length(1, 5000) comment: string;
}
export class UpdateReviewDto extends PartialType(CreateReviewDto, {
  skipNullProperties: false,
}) {}
export class ReviewQueryDto extends PaginationDto {
  @Optional() @ToInteger() @IsInt() @Min(1) @Max(5) rating?: number;
  @Optional() @IsIn(['newest', 'oldest']) sort?: 'newest' | 'oldest';
}
