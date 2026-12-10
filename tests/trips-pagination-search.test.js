import { describe, expect, test } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import { getDb } from '../src/db/connect.js';
import seededTrips from '../src/db/seeds/trips.json' with { type: 'json' };

async function getPage(query) {
  const response = await request(app).get('/api/trips').query(query);

  expect(response.status).toBe(200);
  expect(response.headers['content-type']).toContain('application/json');

  return response.body;
}

describe('GET /api/trips pagination and search', () => {
  test('returns ten trips on page one and the remaining two on page two', async () => {
    const template = seededTrips.find(trip => trip.id === 'alpine-panorama');
    const extraTrips = Array.from({ length: 6 }, (_, index) => {
      const trip = {
        ...template,
        id: `extra-${index}`,
        name: `Test Express ${index}`,
      };

      delete trip._id;
      return trip;
    });
    await getDb().collection('trips').insertMany(extraTrips);

    const orderedIds = [...seededTrips, ...extraTrips]
      .sort((a, b) => a.name.localeCompare(b.name, 'en'))
      .map(trip => trip.id);

    const firstPage = await getPage({ page: 1 });
    const secondPage = await getPage({ page: 2 });

    expect(firstPage).toMatchObject({
      currentPage: 1,
      totalPages: 2,
      totalTrips: 12,
    });
    expect(secondPage).toMatchObject({
      currentPage: 2,
      totalPages: 2,
      totalTrips: 12,
    });

    expect(firstPage.trips.map(trip => trip.id)).toEqual(orderedIds.slice(0, 10));
    expect(secondPage.trips.map(trip => trip.id)).toEqual(orderedIds.slice(10));
  });

  test.each([
    ['region', { region: 'central' }, ['alpine-panorama', 'gorge-explorer']],
    [
      'season',
      { season: 'autumn' },
      ['alpine-panorama', 'gorge-explorer', 'romantic-gorge'],
    ],
    ['partial name', { keyword: 'paNOr' }, ['alpine-panorama']],
    ['description', { keyword: 'CRANES' }, ['winter-wetlands']],
    [
      'combined filters',
      { region: 'kansai', season: 'autumn', keyword: 'river' },
      ['romantic-gorge'],
    ],
    ['no matches', { keyword: 'no-such-trip-xyz' }, []],
  ])('returns matching trips and metadata for %s', async (_label, filters, expectedIds) => {
    const page = await getPage({ page: 1, ...filters });

    expect(page.trips.map(trip => trip.id).sort()).toEqual(expectedIds);
    expect(page).toMatchObject({
      currentPage: 1,
      totalPages: expectedIds.length ? 1 : 0,
      totalTrips: expectedIds.length,
    });
  });
});