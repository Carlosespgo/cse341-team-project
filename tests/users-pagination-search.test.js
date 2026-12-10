import bcrypt from 'bcrypt';
import request from 'supertest';
import { beforeEach, describe, expect, test } from 'vitest';
import app from '../app.js';
import { getDb } from '../src/db/connect.js';

const password = 'SearchTest123!';
const adminEmail = 'office@example.test';

const customerNames = Array.from({ length: 11 }, (_, index) =>
  'rider-' + String(index + 1).padStart(2, '0')
);

async function signIn(email) {
  const agent = request.agent(app);

  await agent.post('/login')
    .type('form')
    .send({ email, password })
    .expect(303);

  return agent;
}

async function getPage(agent, query) {
  const response = await agent.get('/api/users')
    .query(query)
    .expect(200)
    .expect('Content-Type', /json/);

  return response.body;
}

function expectPage(body, names, currentPage, totalPages, totalUsers) {
  expect(body).toMatchObject({ currentPage, totalPages, totalUsers });
  expect(body.users.map(user => user.username)).toEqual(names);
}

describe('GET /api/users pagination and search', () => {
  beforeEach(async () => {
    const db = getDb();
    const roles = db.collection('roles');
    const adminRole = await roles.insertOne({ name: 'admin' });
    const customerRole = await roles.insertOne({ name: 'customer' });
    const passwordHash = await bcrypt.hash(password, 4);

    const customers = customerNames.map((username, index) => ({
      username,
      displayName: index === 0 ? 'Aurora Rider' : 'Passenger ' + (index + 1),
      email: 'inbox' + (index + 1) + '@example.test',
      role: customerRole.insertedId,
      passwordHash,
    }));

    await db.collection('users').insertMany([
      ...customers.reverse(),
      {
        username: 'admin',
        displayName: 'Aurora Manager',
        email: adminEmail,
        role: adminRole.insertedId,
        passwordHash,
      },
    ]);
  });

  test('an admin gets ten sorted users on page one and two on page two', async () => {
    const agent = await signIn(adminEmail);
    const names = ['admin', ...customerNames];

    expectPage(await getPage(agent, { page: 1 }), names.slice(0, 10), 1, 2, 12);
    expectPage(await getPage(agent, { page: 2 }), names.slice(10), 2, 2, 12);
  });

  test('role filtering counts and paginates only customers', async () => {
    const agent = await signIn(adminEmail);
    const first = await getPage(agent, { page: 1, role: 'customer' });
    const second = await getPage(agent, { page: 2, role: 'customer' });

    expectPage(first, customerNames.slice(0, 10), 1, 2, 11);
    expectPage(second, ['rider-11'], 2, 2, 11);

    for (const user of [...first.users, ...second.users]) {
      expect(user.role.name).toBe('customer');
    }
  });

  test.each([
    ['display name', { keyword: 'UROR' }, ['admin', 'rider-01']],
    ['username', { keyword: 'DER-03' }, ['rider-03']],
    ['email', { keyword: 'BOX7@' }, ['rider-07']],
    ['role and keyword', { role: 'customer', keyword: 'aurora' }, ['rider-01']],
    ['no matches', { keyword: 'no-such-account-xyz' }, []],
  ])('returns matching users and metadata for %s', async (_label, filters, names) => {
    const agent = await signIn(adminEmail);
    const body = await getPage(agent, { page: 1, ...filters });

    expectPage(body, names, 1, names.length ? 1 : 0, names.length);
  });

  test('a customer can search only their own account and count', async () => {
    const agent = await signIn('inbox1@example.test');

    const own = await getPage(agent, { page: 1, keyword: 'aurora' });
    expectPage(own, ['rider-01'], 1, 1, 1);

    const hidden = await getPage(agent, {
      page: 1,
      role: 'admin',
      keyword: 'aurora',
    });
    expectPage(hidden, [], 1, 0, 0);
  });
});