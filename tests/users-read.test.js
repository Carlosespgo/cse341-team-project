import bcrypt from 'bcrypt';
import request from 'supertest';
import { beforeEach, describe, expect, test } from 'vitest';
import app from '../app.js';
import { getDb } from '../src/db/connect.js';

const password = 'TestPassword123!';
let admin;
let customer;

async function seedAccount(role, passwordHash) {
  const db = getDb();
  const roleResult = await db.collection('roles').insertOne({ name: role });

  const profile = {
    displayName: 'Test ' + role,
    username: role,
    email: role + '@example.test',
  };

  const result = await db.collection('users').insertOne({
    ...profile,
    role: roleResult.insertedId,
    passwordHash,
  });

  return {
    ...profile,
    _id: result.insertedId.toString(),
    role: { name: role },
  };
}

async function signIn(profile) {
  const agent = request.agent(app);

  await agent.post('/login')
    .type('form')
    .send({ email: profile.email, password })
    .expect(303);

  return agent;
}

describe('Users API reads', () => {
  beforeEach(async () => {
    const hash = await bcrypt.hash(password, 4);
    admin = await seedAccount('admin', hash);
    customer = await seedAccount('customer', hash);
  });

  test('an administrator can list both public profiles', async () => {
    const agent = await signIn(admin);
    const response = await agent.get('/api/users').expect(200);

    expect(response.body).toEqual([admin, customer]);
  });

  test('a customer sees only their own public profile in the list', async () => {
    const agent = await signIn(customer);
    const response = await agent.get('/api/users').expect(200);

    expect(response.body).toEqual([customer]);
  });

  test('an administrator can read another account by ID', async () => {
    const agent = await signIn(admin);
    const response = await agent.get('/api/users/' + customer._id).expect(200);

    expect(response.body).toEqual(customer);
  });

  test('a customer can read their own account by ID', async () => {
    const agent = await signIn(customer);
    const response = await agent.get('/api/users/' + customer._id).expect(200);

    expect(response.body).toEqual(customer);
  });

  test('a customer cannot read another account by ID', async () => {
    const agent = await signIn(customer);
    const response = await agent.get('/api/users/' + admin._id).expect(403);

    expect(response.body).toEqual({ message: 'Forbidden' });
  });

  test('both read endpoints require a signed-in session', async () => {
    for (const path of ['/api/users', '/api/users/' + customer._id]) {
      const response = await request(app).get(path).expect(401);

      expect(response.body).toEqual({ message: 'Authentication required' });
    }
  });

  test('an administrator gets 404 for an account that no longer exists', async () => {
    const agent = await signIn(admin);
    await getDb().collection('users').deleteOne({ email: customer.email });

    const response = await agent.get('/api/users/' + customer._id).expect(404);

    expect(response.body).toEqual({ message: 'User not found.' });
  });
});