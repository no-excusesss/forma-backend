import { BadRequestException } from '@nestjs/common';
import type { PipeTransform, Type } from '@nestjs/common';
import { plainToInstance, Transform } from 'class-transformer';
import { IsInt, Max, Min, ValidateIf, validate } from 'class-validator';

// Unlike IsOptional, this permits omission but does not silently accept null.
export const Optional = () =>
  ValidateIf((_object, value) => value !== undefined);
export const Trim = () =>
  Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));
export const Lowercase = () =>
  Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  );
export const ToInteger = () =>
  Transform(({ value }) =>
    typeof value === 'string' && /^-?\d+$/.test(value) ? Number(value) : value,
  );

// Explicit DTO classes keep validation identical in tsc and Vitest's transpiler.
export class ValidateDto<T extends object> implements PipeTransform {
  constructor(private readonly dto: Type<T>) {}

  async transform(value: unknown) {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
      throw new BadRequestException('Expected an object.');
    }
    const result = plainToInstance(this.dto, value);
    const errors = await validate(result, {
      whitelist: true,
      forbidNonWhitelisted: true,
      forbidUnknownValues: true,
    });
    if (errors.length) {
      throw new BadRequestException(
        errors.flatMap((error) =>
          Object.values(
            error.constraints ?? { field: `${error.property} is invalid` },
          ),
        ),
      );
    }
    return result;
  }
}

export class PaginationDto {
  @ToInteger()
  @IsInt()
  @Min(1)
  @Max(10_000)
  page = 1;

  @ToInteger()
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;
}

export function pageResult<T>(items: T[], total: number, query: PaginationDto) {
  return {
    items,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    },
  };
}
