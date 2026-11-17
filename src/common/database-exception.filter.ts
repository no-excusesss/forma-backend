import { Catch, HttpStatus } from '@nestjs/common';
import type { ArgumentsHost, ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';
import { Prisma } from '../generated/prisma/client.js';

@Catch(Prisma.PrismaClientKnownRequestError)
export class DatabaseExceptionFilter implements ExceptionFilter {
  catch(error: Prisma.PrismaClientKnownRequestError, host: ArgumentsHost) {
    const [status, message] =
      error.code === 'P2002'
        ? [
            HttpStatus.CONFLICT,
            'A record with these unique fields already exists.',
          ]
        : error.code === 'P2025'
          ? [HttpStatus.NOT_FOUND, 'The requested record was not found.']
          : ['P2003', 'P2004', 'P2020'].includes(error.code)
            ? [
                HttpStatus.BAD_REQUEST,
                'The request violates a database relationship or constraint.',
              ]
            : error.code === 'P2034'
              ? [
                  HttpStatus.CONFLICT,
                  'Concurrent update detected. Please retry.',
                ]
              : [
                  HttpStatus.INTERNAL_SERVER_ERROR,
                  'The database operation could not be completed.',
                ];
    host
      .switchToHttp()
      .getResponse<Response>()
      .status(status as number)
      .json({ statusCode: status, message });
  }
}
