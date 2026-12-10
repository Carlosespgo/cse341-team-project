import bcrypt from 'bcrypt';
import request from 'supertest';
import { beforeEach, describe, expect, test } from 'vitest';
import app from '../app.js';
import { getDb } from '../src/db/connect.js';

const password = 'WriteTest123!';
const changes = {
  displayName: 'Updated Customer',
  username: 'updated-customer',
  email: 'updated@example.test',
};

let users;
let customer;
let admin;

async function seedAccount(role, passwordHash) {
  const roles = getDb().collection('roles');
  const { insertedId: roleId } = await roles.insertOne({ name: role });

  const account = {
    displayName: 'Test ' + role,
    username: role,
    email: role + '@example.test',
    role: roleId,
    passwordHash,
  };

  const { insertedId } = await users.insertOne(account);
  return { ...account, _id: insertedId };
}

async function signIn(account) {
  const agent = request.agent(app);

  await agent.post('/login')
    .type('form')
    .send({ email: account.email, password })
    .expect(303);

  return agent;
}

describe('User registration and API writes', () => {
  beforeEach(async () => {
    users = getDb().collection('users');
    const hash = await bcrypt.hash(password, 4);

    customer = await seedAccount('customer', hash);
    admin = await seedAccount('admin', hash);
  });

  test('registration creates a customer with a hashed password and redirects to login', async () => {
    const profile = {
      displayName: 'New Rider',
      username: 'new-rider',
      email: 'new-rider@example.test',
    };

    await request(app).post('/register')
      .type('form')
      .send({ ...profile, password })
      .expect(303)
      .expect('Location', '/login');

    const saved = await users.findOne({ email: profile.email });
    expect(saved).toMatchObject({ ...profile, role: customer.role });
    expect(saved).not.toHaveProperty('password');
    expect(await bcrypt.compare(password, saved.passwordHash)).toBe(true);
  });

  test('registration rejects a missing password and creates no account', async () => {
    const response = await request(app).post('/register')
      .type('form')
      .send(changes)
      .expect(400);

    expect(response.text).toContain('Please complete all fields.');
    expect(await users.findOne({ email: changes.email })).toBeNull();
  });

  test.each(['owner', 'admin'])('%s can update the customer profile', async actor => {
    const agent = await signIn(actor === 'owner' ? customer : admin);

    const response = await agent.put('/api/users/' + customer._id)
      .send(changes)
      .expect(200);

    expect(response.body).toEqual({
      _id: customer._id.toString(),
      ...changes,
      role: { name: 'customer' },
    });

    const saved = await users.findOne({ _id: customer._id });
    expect(saved).toEqual({ ...customer, ...changes });
  });

  test.each(['owner', 'admin'])('%s can delete the customer account', async actor => {
    const isOwner = actor === 'owner';
    const agent = await signIn(isOwner ? customer : admin);

    const response = await agent.delete('/api/users/' + customer._id)
      .expect(200);

    expect(response.body).toEqual({ signedOut: isOwner });
    expect(await users.findOne({ _id: customer._id })).toBeNull();
    expect(await users.findOne({ _id: admin._id })).toEqual(admin);

    await agent.get('/api/users').expect(isOwner ? 401 : 200);
  });

  describe.each([
    ['guest', 401, 'Authentication required'],
    ['customer', 403, 'Forbidden'],
  ])('writes as %s', (actor, status, message) => {
    test.each(['put', 'delete'])('%s is denied on another account', async method => {
      const client = actor === 'guest' ? request(app) : await signIn(customer);
      const call = client[method]('/api/users/' + admin._id);

      if (method === 'put') call.send(changes);

      const response = await call.expect(status);
      expect(response.body).toEqual({ message });
      expect(await users.findOne({ _id: admin._id })).toEqual(admin);
    });
  });
});