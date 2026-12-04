import { CustomersService } from './customers.service';

describe('CustomersService age eligibility', () => {
  const service = new CustomersService({} as never, { get: jest.fn() } as never);
  const isAdult = (date: string) =>
    (service as unknown as { isAdult: (value: string) => boolean }).isAdult(date);

  it('accepts a clearly adult birth date', () => {
    expect(isAdult('1990-01-01')).toBe(true);
  });

  it('rejects a person who is not yet 18', () => {
    const now = new Date();
    const year = now.getUTCFullYear() - 17;
    const date = year + '-12-31';
    expect(isAdult(date)).toBe(false);
  });

  it('rejects a future birth date and malformed dates', () => {
    expect(isAdult('2099-01-01')).toBe(false);
    expect(isAdult('not-a-date')).toBe(false);
  });
});
