import bcrypt from 'bcrypt';
import request from 'supertest';
import { describe, expect, test } from 'vitest';
import app from '../app.js';
import { getDb } from '../src/db/connect.js';
import seededTrips from '../src/db/seeds/trips.json' with { type: 'json' };

const tripId = 'alpine-panorama';
const seed = seededTrips.find(trip => trip.id === tripId);
const newTrip = { ...seed, id: 'test-mountain-express', name: 'Test Mountain Express' };
const updates = {
  startStation: seed.endStation,
  endStation: seed.startStation,
  scheduleIds: [],
};

async function signIn(role) {
  const db = getDb();
  const { insertedId } = await db.collection('roles').insertOne({ name: role });
  const email = role + '@example.test';
  const password = 'TripTest2026!';
  await db.collection('users').insertOne({
    displayName: 'Test ' + role,
    username: role,
    email,
    passwordHash: await bcrypt.hash(password, 4),
    role: insertedId,
  });

  const agent = request.agent(app);
  await agent.post('/login').type('form').send({ email, password }).expect(303);
  return agent;
}

describe('Trips API writes', () => {
  test('an administrator can create a trip and persist its details', async () => {
    const agent = await signIn('admin');
    const trips = getDb().collection('trips');
    expect(await trips.findOne({ id: newTrip.id })).toBeNull();

    const response = await agent.post('/api/trips').send(newTrip);
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject(newTrip);
    expect(await trips.findOne({ id: newTrip.id })).toMatchObject(newTrip);
  });

  test('an administrator can change both stations and keep the selected schedules', async () => {
    const agent = await signIn('admin');
    const db = getDb();
    const schedules = db.collection('schedules');
    const selected = await schedules.find({ tripId }).sort({ id: 1 }).toArray();
    expect(selected.length).toBeGreaterThan(0);

    const ids = selected.map(schedule => schedule.id);
    const stations = { startStation: seed.endStation, endStation: seed.startStation };
    const response = await agent.patch('/api/trips/' + tripId)
      .send({ ...stations, scheduleIds: ids });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ id: tripId, ...stations });
    expect(await db.collection('trips').findOne({ id: tripId })).toMatchObject(stations);
    expect(await schedules.find({ tripId }).sort({ id: 1 }).toArray()).toEqual(selected);
  });

  test('an administrator can delete a trip and release its schedules', async () => {
    const agent = await signIn('admin');
    const db = getDb();
    const trips = db.collection('trips');
    const schedules = db.collection('schedules');
    expect(await trips.findOne({ id: tripId })).toMatchObject({ name: seed.name });
    const ids = await schedules.distinct('id', { tripId });
    expect(ids.length).toBeGreaterThan(0);

    const response = await agent.delete('/api/trips/' + tripId);
    expect(response.status).toBe(204);
    expect(response.text).toBe('');
    expect(await trips.findOne({ id: tripId })).toBeNull();
    const released = await schedules.find({ id: { $in: ids } }).toArray();
    expect(released).toHaveLength(ids.length);
    for (const schedule of released) expect(schedule.tripId).toBeNull();
  });

  const operations = [
    ['post', '/api/trips', newTrip],
    ['patch', '/api/trips/' + tripId, updates],
    ['delete', '/api/trips/' + tripId, undefined],
  ];

  describe.each([
    ['guest', 401, 'Authentication required'],
    ['customer', 403, 'Forbidden'],
  ])('permissions for %s', (role, status, message) => {
    test.each(operations)('%s %s refuses the write and preserves stored data', async (method, url, body) => {
      const client = role === 'guest' ? request(app) : await signIn(role);
      const db = getDb();
      const trips = db.collection('trips');
      const schedules = db.collection('schedules');
      const beforeTrips = await trips.find({}).sort({ id: 1 }).toArray();
      const beforeSchedules = await schedules.find({}).sort({ id: 1 }).toArray();

      const call = client[method](url);
      if (body) call.send(body);
      const response = await call;

      expect(response.status).toBe(status);
      expect(response.body).toMatchObject({ message });
      expect(await trips.find({}).sort({ id: 1 }).toArray()).toEqual(beforeTrips);
      expect(await schedules.find({}).sort({ id: 1 }).toArray()).toEqual(beforeSchedules);
    });
  });
});
