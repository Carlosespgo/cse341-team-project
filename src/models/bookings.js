import Booking from './schemas/bookings.js';
import { generateConfirmationCode } from '../includes/helpers.js';
import Schedule from './schemas/schedules.js';
import { getTripById } from './trips.js';

export async function createBooking({
  tripId,
  scheduleId,
  ticketClass,
  selectedDay,
  passengers,
}) {
  return Booking.create({
    id: generateConfirmationCode(),
    tripId,
    scheduleId,
    ticketClass,
    selectedDay,
    passengers,
  });
}

export async function getAllBookings() {
  return Booking.find({}).sort({ createdAt: -1 }).lean();
}

export async function getBookingsPage(user, page = 1, filters = {}) {
  const pageSize = 1;
  const filter = {};

  if (user.role !== 'admin') {
    if (!user.email) {
      return { bookings: [], currentPage: 1, totalPages: 0, totalBookings: 0 };
    }

    filter['passengers.email'] = user.email;
  }

  const { ticketClass, startDate, endDateExclusive } = filters;

  if (ticketClass) {
    filter.ticketClass = ticketClass;
  }

  if (startDate || endDateExclusive) {
    filter.createdAt = {};

    if (startDate) {
      filter.createdAt.$gte = startDate;
    }

    if (endDateExclusive) {
      filter.createdAt.$lt = endDateExclusive;
    }
  }

  const collation = { locale: 'en', strength: 2 };
  const totalBookings = await Booking.countDocuments(filter).collation(collation);
  const totalPages = Math.ceil(totalBookings / pageSize);
  const currentPage = Math.min(page, Math.max(1, totalPages));

  const bookings = await Booking.find(filter)
    .collation(collation)
    .select({
      _id: 0,
      id: 1,
      tripId: 1,
      scheduleId: 1,
      ticketClass: 1,
      selectedDay: 1,
      createdAt: 1,
      passengerCount: { $size: '$passengers' },
    })
    .sort({ createdAt: -1, _id: -1 })
    .skip((currentPage - 1) * pageSize)
    .limit(pageSize)
    .lean();

  return { bookings, currentPage, totalPages, totalBookings };
}

export async function getBookingById(id) {
  return Booking.findOne({ id }).lean();
}

export async function getBookingFormData(scheduleId) {
  const schedule = await Schedule.findOne({ id: scheduleId }).lean();
  if (!schedule) return null;

  const trip = await getTripById(schedule.tripId);
  if (!trip) return null;

  const ticketClasses = await Booking.db
    .collection('ticketClasses')
    .find({})
    .toArray();

  const ticketOptions = ticketClasses.map(ticket => ({
    class: ticket.class,
    name: ticket.name,
    price: trip.distance * ticket.pricePerKm,
    amenities: ticket.amenities,
    description: ticket.description,
  }));

  return { schedule, ticketOptions };
}

export async function getBookingsByPassengerEmail(email) {
  return Booking.find({ 'passengers.email': email })
    .collation({ locale: 'en', strength: 2 })
    .select({
      _id: 0,
      id: 1,
      tripId: 1,
      scheduleId: 1,
      ticketClass: 1,
      selectedDay: 1,
      createdAt: 1,
      passengerCount: { $size: '$passengers' },
    })
    .sort({ createdAt: -1 })
    .lean();
}

function bookingAccessFilter(bookingId, user) {
  if (user.role === 'admin') {
    return { id: bookingId };
  }
  return { id: bookingId, 'passengers.email': user.email };
}

export async function updateBookingDay(bookingId, user, selectedDay) {
  if (user.role !== 'admin' && !user.email) {
    return 'not-found';
  }

  const filter = bookingAccessFilter(bookingId, user);
  const collation = { locale: 'en', strength: 2 };

  const booking = await Booking.findOne(filter)
    .collation(collation)
    .select('scheduleId')
    .lean();

  if (!booking) return 'not-found';

  const schedule = await Schedule.findOne({ id: booking.scheduleId })
    .select('daysOfWeek')
    .lean();

  if (!schedule || !schedule.daysOfWeek.includes(selectedDay)) {
    return 'invalid-day';
  }

  const result = await Booking.updateOne(
    { ...filter, scheduleId: booking.scheduleId },
    { $set: { selectedDay } },
    { collation, runValidators: true }
  );

  return result.matchedCount === 1 ? 'updated' : 'not-found';
}

export async function deleteBookingById(bookingId, user) {
  if (user.role !== 'admin' && !user.email) {
    return false;
  }

  const filter = bookingAccessFilter(bookingId, user);
  const result = await Booking.deleteOne(filter)
    .collation({ locale: 'en', strength: 2 });

  return result.deletedCount === 1;
}