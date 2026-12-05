import { validate } from 'class-validator';
import { CustomerConfirmEmailDto } from './customer-confirm-email.dto';

describe('CustomerConfirmEmailDto', () => {
  const makeDto = (code: string) => {
    const dto = new CustomerConfirmEmailDto();
    dto.email = 'client@example.test';
    dto.code = code;
    return dto;
  };

  it('accepts an email address and exactly six numeric digits', async () => {
    await expect(validate(makeDto('123456'))).resolves.toHaveLength(0);
  });

  it.each(['12345', '1234567', '12A456', '\\12345', ''])(
    'rejects an invalid verification code: %s',
    async (code) => {
      const errors = await validate(makeDto(code));
      expect(errors.some((error) => error.property === 'code')).toBe(true);
    },
  );
});
