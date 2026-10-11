import { validate } from 'class-validator';
import { CreateMessageDto } from './create-message.dto';

describe('CreateMessageDto', () => {
  it.each(['user', 'assistant', 'system'])(
    'accepts the %s role',
    async (role) => {
      const dto = new CreateMessageDto();
      dto.role = role;
      dto.content = 'Hello ASTRA';

      await expect(validate(dto)).resolves.toHaveLength(0);
    },
  );

  it('rejects an unsupported role', async () => {
    const dto = new CreateMessageDto();
    dto.role = 'admin';
    dto.content = 'Hello ASTRA';

    const errors = await validate(dto);

    expect(errors.length).toBeGreaterThan(0);
  });

  it('rejects empty content', async () => {
    const dto = new CreateMessageDto();
    dto.role = 'user';
    dto.content = '';

    const errors = await validate(dto);

    expect(errors.length).toBeGreaterThan(0);
  });

  it('rejects content longer than 10000 characters', async () => {
    const dto = new CreateMessageDto();
    dto.role = 'user';
    dto.content = 'A'.repeat(10001);

    const errors = await validate(dto);

    expect(errors.length).toBeGreaterThan(0);
  });

  it('rejects non-string content', async () => {
    const dto = new CreateMessageDto();
    dto.role = 'user';
    dto.content = 123 as any;

    const errors = await validate(dto);

    expect(errors.length).toBeGreaterThan(0);
  });
});