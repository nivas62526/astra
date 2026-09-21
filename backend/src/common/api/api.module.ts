import { Global, Module } from '@nestjs/common';
import { ApiResponseInterceptor } from './api-response.interceptor';
import { GlobalExceptionFilter } from '../errors/global-exception.filter';

@Global()
@Module({
  providers: [ApiResponseInterceptor, GlobalExceptionFilter],
  exports: [ApiResponseInterceptor, GlobalExceptionFilter],
})
export class ApiModule {}
