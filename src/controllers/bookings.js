import {
    createBooking,
    getAllBookings as findAllBookings,
    getBookingsPage,
    getBookingById,
    getBookingFormData,
    getBookingsByPassengerEmail,
    updateBookingDay,
    deleteBookingById
} from '../models/bookings.js';

function parseBookingDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null;
  }

  const date = new Date(`${value}T00:00:00.000Z`);

  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    return null;
  }

  return date;
}

export async function getAllBookings(req, res) {
  try {
    const { page, ticketClass, startDate, endDate } = req.query;
    const hasFilters = [ticketClass, startDate, endDate]
      .some(value => value !== undefined);

    if (page === undefined && !hasFilters) {
      if (req.user.role !== 'admin') {
        return getMyBookings(req, res);
      }

      const bookings = await findAllBookings();
      return res.status(200).json(bookings);
    }

    const requestedPage = page ?? '1';

    if (
      typeof requestedPage !== 'string' ||
      !/^[1-9]\d*$/.test(requestedPage) ||
      !Number.isSafeInteger(Number(requestedPage))
    ) {
      return res.status(400).json({
        message: 'Page must be a positive whole number.',
      });
    }

    if (ticketClass !== undefined && typeof ticketClass !== 'string') {
      return res.status(400).json({ message: 'Provide one ticket class.' });
    }

    const start = parseBookingDate(startDate);
    const end = parseBookingDate(endDate);

    if ((startDate !== undefined && !start) || (endDate !== undefined && !end)) {
      return res.status(400).json({
        message: 'Use a valid date in YYYY-MM-DD format.',
      });
    }

    if (start && end && start > end) {
      return res.status(400).json({
        message: 'Start date must be on or before end date.',
      });
    }

    if (end) {
      end.setUTCDate(end.getUTCDate() + 1);
    }

    const result = await getBookingsPage(req.user, Number(requestedPage), {
      ticketClass: ticketClass?.trim(),
      startDate: start,
      endDateExclusive: end,
    });

    return res.status(200).json(result);
  } catch (error) {
    console.error('Error fetching bookings:', error);
    return res.status(500).json({ error: 'Failed to fetch bookings' });
  }
}

export async function processBookingRequest(req, res, next) {
  try {
    const booking = await createBooking(req.body);
    return res.redirect(303, `/trips/confirmation/${booking.id}`);
  } catch (error) {
    if (error.name === 'ValidationError') {
        for (const [field, issue] of Object.entries(error.errors)) {
            console.log(`Campo: ${field} | Regla: ${issue.kind}`);
        }

        return res.status(400).send('Please check the booking and passenger details.');
    }

    return next(error);
  }
}

export async function bookingConfirmationPage(req, res, next) {
  try {
    const booking = await getBookingById(req.params.confirmationId);

    if (!booking) {
      return res.status(404).render('errors/404', { title: 'Booking Not Found' });
    }

    return res.render('trips/confirm', {
      title: 'Trip Confirmation',
      booking,
    });
  } catch (error) {
    return next(error);
  }
}

export async function bookingPage(req, res, next) {
  try {
    const scheduleId = Number(req.params.scheduleId);

    if (!Number.isSafeInteger(scheduleId) || scheduleId < 1) {
      return res.status(404).render('errors/404', { title: 'Schedule Not Found' });
    }

    const data = await getBookingFormData(scheduleId);
    if (!data) {
      return res.status(404).render('errors/404', { title: 'Schedule Not Found' });
    }

    return res.render('trips/book', {
      title: 'Book Trip',
      schedule: data.schedule,
      ticketOptions: data.ticketOptions,
    });
  } catch (error) {
    return next(error);
  }
}

export function bookingsAdminPage(req, res) {
  return res.render('bookings', { title: 'Bookings Admin' });
}

export async function getMyBookings(req, res) {
  try {
    if (!req.user?.email) {
      return res.status(401).json({ message: 'Please log in again.' });
    }

    const bookings = await getBookingsByPassengerEmail(req.user.email);
    return res.status(200).json(bookings);
  } catch (error) {
    console.error('Error fetching user bookings:', error);
    return res.status(500).json({ message: 'Failed to fetch your bookings.' });
  }
}

export async function updateBooking(req, res) {
  const { selectedDay } = req.body ?? {};

  if (typeof selectedDay !== 'string' || !selectedDay.trim()) {
    return res.status(400).json({ message: 'A day is required.' });
  }

  try {
    const day = selectedDay.trim().toLowerCase();
    const result = await updateBookingDay(req.params.id, req.user, day);

    if (result === 'not-found') {
      return res.status(404).json({ message: 'Booking not found.' });
    }

    if (result === 'invalid-day') {
      return res.status(400).json({
        message: 'This schedule does not operate on that day.',
      });
    }

    return res.status(200).json({ selectedDay: day });
  } catch (error) {
    console.error('Error updating booking:', error.name);
    return res.status(500).json({ message: 'Unable to update booking.' });
  }
}

export async function deleteBooking(req, res) {
  try {
    const deleted = await deleteBookingById(req.params.id, req.user);

    if (!deleted) {
      return res.status(404).json({ message: 'Booking not found.' });
    }

    return res.status(204).end();
  } catch (error) {
    console.error('Error deleting booking:', error.name);
    return res.status(500).json({ message: 'Unable to delete booking.' });
  }
}