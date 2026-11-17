import { PartialType } from '@nestjs/mapped-types';
import {
  IsDateString,
  IsEnum,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
  IsNotIn,
} from 'class-validator';
import { Gender } from '../../generated/prisma/enums.js';
import { Lowercase, Trim } from '../../common/validation.js';

export class CreateProfileDto {
  @Trim() @IsString() @Length(1, 80) firstName: string;
  @Trim() @IsString() @Length(1, 80) lastName: string;
  @Lowercase()
  @IsString()
  @Length(3, 40)
  @Matches(/^[a-z0-9_]+$/)
  @IsNotIn(['me', 'profile'])
  username: string;
  @IsOptional()
  @Trim()
  @IsString()
  @Matches(/^\+?[0-9 ()-]{7,30}$/)
  phoneNumber?: string | null;
  @IsOptional() @Trim() @IsString() @MaxLength(2000) bio?: string | null;
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  dateOfBirth?: string | null;
  @IsOptional() @Trim() @IsString() @Length(1, 80) nationality?: string | null;
  @IsOptional() @Trim() @IsString() @Length(1, 80) country?: string | null;
  @IsOptional() @Trim() @IsString() @Length(1, 100) state?: string | null;
  @IsOptional() @Trim() @IsString() @Length(1, 100) city?: string | null;
  @IsOptional() @IsEnum(Gender) gender?: Gender | null;
  @IsOptional()
  @Trim()
  @IsString()
  @Matches(/^[a-zA-Z]{2,3}(-[a-zA-Z0-9]{2,8})*$/)
  @MaxLength(20)
  preferredLanguage?: string | null;
  @IsOptional() @Trim() @IsString() @MaxLength(500) address?: string | null;
}

export class UpdateProfileDto extends PartialType(CreateProfileDto, {
  skipNullProperties: false,
}) {}
