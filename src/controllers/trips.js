import {
  createTrip as insertTrip,
  getTripById as findTripById,
  getAllTrips as findAllTrips,
  getTripEditOptions as findTripEditOptions,
  updateTrip as updateTripModel,
  deleteTrip as deleteTripModel,
  getTripsPage,
  getTripFilterOptions,
} from '../models/trips.js';

export async function createTrip(req, res, next) {
  const fields = [
    'id', 'name', 'description', 'region', 'startStation', 'endStation',
    'duration', 'distance', 'highlights', 'bestSeason', 'operatingMonths', 'imageUrl',
  ];

  try {
    const data = {};
    for (const field of fields) {
      if (Object.hasOwn(req.body ?? {}, field)) data[field] = req.body[field];
    }

    const trip = await insertTrip(data);
    if (!trip) {
      return res.status(400).json({ error: 'Select existing stations.' });
    }

    return res.status(201).json(trip);
  } catch (error) {
    if (error.name === 'ValidationError') {
      return res.status(400).json({ error: 'Invalid trip details.' });
    }
    if (error.code === 11000) {
      return res.status(409).json({ error: 'Trip ID already exists.' });
    }
    return next(error);
  }
}

export async function getTripById(req, res) {
  try {
    const { id } = req.params;
    const trip = await findTripById(id);

    if (!trip) {
      return res.status(404).json({ error: 'Trip not found' });
    }

    return res.status(200).json(trip);
  } catch (error) {
    console.error('Error fetching trip:', error);
    return res.status(500).json({ error: 'Failed to fetch trip' });
  }
}

export async function getAllTrips(req, res) {
  try {
    const { page, region, season, keyword } = req.query;
    const filterValues = [region, season, keyword];

    if (page === undefined && filterValues.every(value => value === undefined)) {
      const trips = await findAllTrips();
      return res.status(200).json(trips);
    }

    if (filterValues.some(value => value !== undefined && typeof value !== 'string')) {
      return res.status(400).json({
        error: 'Provide only one value for each filter.',
      });
    }

    const requestedPage = page ?? '1';

    if (
      typeof requestedPage !== 'string' ||
      !/^[1-9]\d*$/.test(requestedPage) ||
      !Number.isSafeInteger(Number(requestedPage))
    ) {
      return res.status(400).json({
        error: 'Page must be a positive whole number.',
      });
    }

    const result = await getTripsPage(Number(requestedPage), {
      region: region?.trim(),
      season: season?.trim(),
      keyword: keyword?.trim(),
    });

    return res.status(200).json(result);
  } catch (error) {
    console.error('Error fetching trips:', error);
    return res.status(500).json({ error: 'Failed to fetch trips' });
  }
}

export async function tripDetailsPage(req, res, next) {
  try {
    const { tripId } = req.params;
    const details = await findTripById(tripId);

    if (!details) {
      return res.status(404).render('errors/404', { title: 'Trip Not Found' });
    }

    return res.render('trips/details', {
      title: 'Trip Details',
      details,
    });
  } catch (error) {
    return next(error);
  }
}

export async function listTripsPage(req, res, next) {
  try {
    const { regions, seasons } = await getTripFilterOptions();

    return res.render('trips/list', {
      title: 'Scenic Train Trips',
      regions,
      seasons,
    });
  } catch (error) {
    return next(error);
  }
}

export async function getTripEditOptions(req, res) {
  try {
    const options = await findTripEditOptions();
    return res.status(200).json(options);
  } catch (error) {
    console.error('Error fetching trip edit options:', error);
    return res.status(500).json({ message: 'Unable to load trip edit options.' });
  }
}

export async function updateTrip(req, res, next) {
  const { startStation, endStation, scheduleIds } = req.body ?? {};

  if (
    typeof startStation !== 'string' || !startStation.trim()
    || typeof endStation !== 'string' || !endStation.trim()
    || !Array.isArray(scheduleIds)
  ) {
    return res.status(400).json({
      error: 'Send startStation, endStation, and a scheduleIds array.',
    });
  }

  try {
    const result = await updateTripModel(
      req.params.id,
      startStation.trim(),
      endStation.trim(),
      scheduleIds,
    );

    switch (result.status) {
      case 'updated':
        return res.status(200).json(result.trip);
      case 'not-found':
        return res.status(404).json({ error: 'Trip not found.' });
      case 'invalid-station':
        return res.status(400).json({ error: 'Select existing stations.' });
      case 'invalid-schedule':
        return res.status(400).json({ error: 'Select existing schedules.' });
      case 'schedule-has-bookings':
        return res.status(409).json({
          error: 'A schedule with bookings cannot be removed or reassigned.',
        });
      default:
        return next(new Error('Unexpected trip update result.'));
    }
  } catch (error) {
    return next(error);
  }
}

export async function deleteTrip(req, res, next) {
  try {
    const result = await deleteTripModel(req.params.id);

    switch (result.status) {
      case 'deleted':
        return res.status(204).end();
      case 'not-found':
        return res.status(404).json({ error: 'Trip not found.' });
      case 'trip-has-bookings':
        return res.status(409).json({
          error: 'A trip with bookings cannot be deleted.',
        });
      default:
        return next(new Error('Unexpected trip deletion result.'));
    }
  } catch (error) {
    return next(error);
  }
}