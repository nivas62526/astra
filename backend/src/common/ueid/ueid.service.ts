import { Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';

@Injectable()
export class UeidService {
  generate(prefix: string): string {
    return `${prefix}-${randomUUID()}`;
  }
}
