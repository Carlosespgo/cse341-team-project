import { describe, expect, test } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import seededTrips from '../src/db/seeds/trips.json' with { type: 'json' };

describe('Trips API reads', () => {
  test('GET /api/trips returns every seeded trip as JSON', async () => {
    const response = await request(app).get('/api/trips');

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toContain('application/json');
    expect(Array.isArray(response.body)).toBe(true);

    const actualIds = response.body.map(trip => trip.id).sort();
    const expectedIds = seededTrips.map(trip => trip.id).sort();

    expect(actualIds).toEqual(expectedIds);
    expect(response.body).toContainEqual(expect.objectContaining({
      id: 'alpine-panorama',
      name: 'Alpine Panorama Express',
      region: 'central',
    }));
  });

  test('GET /api/trips/alpine-panorama returns the seeded trip details', async () => {
    const response = await request(app).get('/api/trips/alpine-panorama');

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toContain('application/json');
    expect(response.body).toMatchObject({
      id: 'alpine-panorama',
      name: 'Alpine Panorama Express',
      startStation: 'nagoya',
      endStation: 'toyama',
      distance: 180,
      bestSeason: 'autumn',
    });
  });

  test('GET /api/trips/:id returns 404 for an unknown trip', async () => {
    const response = await request(app).get('/api/trips/missing-trip-for-read-test');

    expect(response.status).toBe(404);
    expect(response.headers['content-type']).toContain('application/json');
    expect(response.body).toMatchObject({ error: 'Trip not found' });
  });
});