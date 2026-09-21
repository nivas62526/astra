import { Controller, Delete, Get, Param, Post, Version } from '@nestjs/common';

import { RedisService } from './redis.service';

@Controller('redis-test')
export class RedisTestController {
  constructor(private readonly redisService: RedisService) {}

  @Post(':key/:value')
  @Version('1')
  async set(@Param('key') key: string, @Param('value') value: string) {
    await this.redisService.set(key, value);

    return {
      success: true,
      operation: 'SET',
      key,
      value,
    };
  }

  @Get(':key')
  @Version('1')
  async get(@Param('key') key: string) {
    const value = await this.redisService.get(key);

    return {
      success: true,
      operation: 'GET',
      key,
      value,
    };
  }

  @Delete(':key')
  @Version('1')
  async delete(@Param('key') key: string) {
    const deleted = await this.redisService.del(key);

    return {
      success: true,
      operation: 'DELETE',
      key,
      deleted,
    };
  }
}
