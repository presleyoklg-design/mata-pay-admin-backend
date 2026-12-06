import { validate } from 'class-validator';
import { CustomerRegisterDto } from './customer-register.dto';

const validRegistration = {
  email: 'client@example.test',
  fullName: 'Client Test',
  password: 'StrongPass123!',
  phone: '+242060000000',
  birthDate: '2000-01-15',
  birthPlace: 'Brazzaville',
  gender: 'MAN',
  country: 'Congo',
  city: 'Brazzaville',
};

async function validateRegistration(overrides: Record<string, unknown> = {}) {
  const dto = Object.assign(new CustomerRegisterDto(), {
    ...validRegistration,
    ...overrides,
  });
  return validate(dto);
}

describe('CustomerRegisterDto', () => {
  it('accepts a complete, valid registration payload', async () => {
    await expect(validateRegistration()).resolves.toHaveLength(0);
  });

  it.each([
    '2026-02-31',
    '2026-12-05T00:00:00Z',
    '05/12/2000',
  ])('rejects a birth date that is not a valid date-only ISO value: %s', async (birthDate) => {
    const errors = await validateRegistration({ birthDate });
    expect(errors.some((error) => error.property === 'birthDate')).toBe(true);
  });

  it('rejects a password shorter than twelve characters', async () => {
    const errors = await validateRegistration({ password: 'Abcdef123!x' });
    expect(errors.some((error) => error.property === 'password')).toBe(true);
  });

  it('rejects an unsupported customer gender value', async () => {
    const errors = await validateRegistration({ gender: 'OTHER' });
    expect(errors.some((error) => error.property === 'gender')).toBe(true);
  });
});
