import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AddressInfo } from 'node:net';
import { CustomersController } from '../src/modules/customers/customers.controller';
import { CustomersService } from '../src/modules/customers/customers.service';
import { PrismaService } from '../src/database/prisma.service';
import { CustomerAuthGuard } from '../src/modules/customers/customer-auth.guard';

describe('Customers registration HTTP contract (e2e)', () => {
  let app: INestApplication;
  let register: jest.Mock;
  let baseUrl: string;

  beforeAll(async () => {
    register = jest.fn().mockResolvedValue({
      status: 'PENDING_EMAIL_VERIFICATION',
      customer: { id: 'customer-test', email: 'adult@example.test', status: 'PENDING' },
    });

    const moduleRef = await Test.createTestingModule({
      controllers: [CustomersController],
      providers: [{
        provide: PrismaService,
        useValue: { customerSession: { findUnique: jest.fn() } },
      }, {
        provide: CustomerAuthGuard,
        useValue: { canActivate: jest.fn().mockReturnValue(false) },
      }, {
        provide: CustomersService,
        useValue: {
          register,
          resendVerification: jest.fn(),
          confirmEmail: jest.fn(),
          login: jest.fn(),
          getProfile: jest.fn(),
          updateProfile: jest.fn(),
          logout: jest.fn(),
        },
      }],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }));
    await app.listen(0, '127.0.0.1');
    const address = app.getHttpServer().address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}/api/v1`;
  });

  afterAll(async () => {
    if (app) await app.close();
  });

  beforeEach(() => register.mockClear());

  const validRegistration = () => ({
    email: 'adult@example.test',
    fullName: 'Client Test',
    password: 'StrongPass123!',
    phone: '+242060000000',
    birthDate: '1990-01-01',
    birthPlace: 'Brazzaville',
    gender: 'MAN',
    country: 'Congo',
    city: 'Brazzaville',
    district: 'Bacongo',
    neighborhood: 'Centre',
  });

  it('accepts the complete client registration payload over HTTP', async () => {
    const response = await fetch(`${baseUrl}/customers/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(validRegistration()),
    });

    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toMatchObject({
      status: 'PENDING_EMAIL_VERIFICATION',
      customer: { email: 'adult@example.test', status: 'PENDING' },
    });
    expect(register).toHaveBeenCalledTimes(1);
    expect(register.mock.calls[0][0]).toMatchObject(validRegistration());
    expect(typeof register.mock.calls[0][1]).toBe('string');
  });

  it('rejects a registration missing the required birthplace', async () => {
    const payload = validRegistration();
    delete (payload as Partial<typeof payload>).birthPlace;

    const response = await fetch(`${baseUrl}/customers/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });

    expect(response.status).toBe(400);
    expect(register).not.toHaveBeenCalled();
  });

  it('rejects passwords shorter than the backend minimum', async () => {
    const response = await fetch(`${baseUrl}/customers/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...validRegistration(), password: 'Short123!' }),
    });

    expect(response.status).toBe(400);
    expect(register).not.toHaveBeenCalled();
  });

  it('rejects unexpected registration fields instead of silently accepting them', async () => {
    const response = await fetch(`${baseUrl}/customers/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...validRegistration(), isAdmin: true }),
    });

    expect(response.status).toBe(400);
    expect(register).not.toHaveBeenCalled();
  });
});
