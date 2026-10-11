import { validate } from 'class-validator';
import { CreateConversationDto } from './create-conversation.dto';

describe('CreateConversationDto', () => {
  it('accepts an omitted title', async () => {
    const dto = new CreateConversationDto();

    await expect(validate(dto)).resolves.toHaveLength(0);
  });

  it('accepts a valid title', async () => {
    const dto = new CreateConversationDto();
    dto.title = 'ASTRA Conversation';

    await expect(validate(dto)).resolves.toHaveLength(0);
  });

  it('rejects an empty title', async () => {
    const dto = new CreateConversationDto();
    dto.title = '';

    const errors = await validate(dto);

    expect(errors.length).toBeGreaterThan(0);
  });

  it('rejects a title longer than 250 characters', async () => {
    const dto = new CreateConversationDto();
    dto.title = 'A'.repeat(251);

    const errors = await validate(dto);

    expect(errors.length).toBeGreaterThan(0);
  });

  it('rejects a non-string title', async () => {
    const dto = new CreateConversationDto();
    dto.title = 123 as any;

    const errors = await validate(dto);

    expect(errors.length).toBeGreaterThan(0);
  });
});