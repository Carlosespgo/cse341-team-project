import Trip from './schemas/trips.js';
import Schedule from './schemas/schedules.js';
import Booking from './schemas/bookings.js';
import { getDb } from '../db/connect.js';

export async function createTrip(data) {
  const trip = new Trip(data);
  await trip.validate();

  const stationIds = [...new Set([trip.startStation, trip.endStation])];
  const count = await getDb().collection('stations').countDocuments({
    id: { $in: stationIds },
  });

  if (count !== stationIds.length) return null;
  return trip.save();
}

export async function getTripById(id) {
  return Trip.findOne({ id }).lean();
}

export async function getAllTrips() {
  return Trip.find({}).lean();
}

export async function getTripsPage(page, { region, season, keyword } = {}) {
  const pageSize = 10;
  const filter = {};

  if (region && region !== 'all') {
    filter.region = region;
  }

  if (season && season !== 'all') {
    filter.bestSeason = season;
  }

  const searchText = keyword?.trim();

  if (searchText) {
    const escapedText = searchText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = new RegExp(escapedText, 'i');

    filter.$or = [
      { name: pattern },
      { description: pattern },
    ];
  }

  const totalTrips = await Trip.countDocuments(filter);
  const totalPages = Math.ceil(totalTrips / pageSize);
  const currentPage = Math.min(page, Math.max(1, totalPages));

  const trips = await Trip.find(filter)
    .sort({ name: 1, _id: 1 })
    .skip((currentPage - 1) * pageSize)
    .limit(pageSize)
    .lean();

  return { trips, currentPage, totalPages, totalTrips };
}

export async function getTripFilterOptions() {
  const [regions, seasons] = await Promise.all([
    Trip.distinct('region'),
    Trip.distinct('bestSeason'),
  ]);

  return {
    regions: regions.filter(Boolean).sort(),
    seasons: seasons.filter(Boolean).sort(),
  };
}

export async function getTripEditOptions() {
  const [stations, schedules] = await Promise.all([
    getDb().collection('stations')
      .find({}, { projection: { _id: 0, id: 1, name: 1 } })
      .sort({ name: 1 })
      .toArray(),

    Schedule.find({})
      .select('id tripId departureTime arrivalTime daysOfWeek -_id')
      .sort({ tripId: 1, departureTime: 1 })
      .lean(),
  ]);

  return { stations, schedules };
}

export async function updateTripStations(tripId, startStation, endStation, session = null,) {
  const stationIds = [...new Set([startStation, endStation])];

  const matchingStations = await getDb()
    .collection('stations')
    .countDocuments({ id: { $in: stationIds } }, { session });

  if (matchingStations !== stationIds.length) {
    return { status: 'invalid-station' };
  }

  const trip = await Trip.findOneAndUpdate(
    { id: tripId },
    { $set: { startStation, endStation } },
    { new: true, runValidators: true, session }
  ).lean();

  if (!trip) {
    return { status: 'not-found' };
  }

  return { status: 'updated', trip };
}

export async function getSelectedSchedules(scheduleIds, session = null) {
  if (!Array.isArray(scheduleIds)) return null;

  const ids = [];

  for (const value of scheduleIds) {
    if (typeof value !== 'string' && typeof value !== 'number') return null;
    if (!/^\d+$/.test(String(value))) return null;

    const id = Number(value);
    if (!Number.isSafeInteger(id)) return null;

    ids.push(id);
  }

  const uniqueIds = [...new Set(ids)];
  const schedules = await Schedule.find({ id: { $in: uniqueIds } })
    .session(session)
    .lean();

  if (schedules.length !== uniqueIds.length) return null;

  return schedules;
}

export async function getTripScheduleChanges(tripId, scheduleIds, session = null) {
  const selected = await getSelectedSchedules(scheduleIds, session);
  if (selected === null) return null;

  const current = await Schedule.find({ tripId }).session(session).lean();
  const selectedIds = new Set(selected.map((schedule) => schedule.id));

  const toAssign = selected.filter((schedule) => schedule.tripId !== tripId);
  const toRemove = current.filter((schedule) => !selectedIds.has(schedule.id));

  return { toAssign, toRemove };
}

export async function updateTripSchedules(tripId, scheduleIds, session) {
  const changes = await getTripScheduleChanges(tripId, scheduleIds, session);
  if (changes === null) return { status: 'invalid-schedule' };

  const assignIds = changes.toAssign.map((schedule) => schedule.id);
  const removeIds = changes.toRemove.map((schedule) => schedule.id);
  const changedIds = [...assignIds, ...removeIds];

  if (changedIds.length === 0) return { status: 'updated' };

  const booking = await Booking.exists({
    scheduleId: { $in: changedIds },
  }).session(session);

  if (booking) return { status: 'schedule-has-bookings' };

  if (assignIds.length > 0) {
    await Schedule.updateMany(
      { id: { $in: assignIds } },
      { $set: { tripId } },
      { session, runValidators: true },
    );
  }

  if (removeIds.length > 0) {
    await Schedule.updateMany(
      { tripId, id: { $in: removeIds } },
      { $set: { tripId: null } },
      { session, runValidators: true },
    );
  }

  return { status: 'updated' };
}

export async function updateTrip(tripId, startStation, endStation, scheduleIds) {
  let failure;

  try {
    return await Trip.db.transaction(async (session) => {
      const tripResult = await updateTripStations(
        tripId,
        startStation,
        endStation,
        session,
      );

      if (tripResult.status !== 'updated') return tripResult;

      const scheduleResult = await updateTripSchedules(tripId, scheduleIds, session);

      if (scheduleResult.status !== 'updated') {
        failure = new Error(scheduleResult.status);
        throw failure;
      }

      return tripResult;
    });
  } catch (error) {
    if (error === failure) return { status: error.message };
    throw error;
  }
}

export async function deleteTrip(tripId) {
  return Trip.db.transaction(async (session) => {
    const trip = await Trip.findOne({ id: tripId }).session(session);
    if (!trip) return { status: 'not-found' };

    const booking = await Booking.exists({ tripId }).session(session);
    if (booking) return { status: 'trip-has-bookings' };

    await Schedule.updateMany(
      { tripId },
      { $set: { tripId: null } },
      { session, runValidators: true },
    );

    await trip.deleteOne({ session });

    return { status: 'deleted' };
  });
}