import {
  getUserProfileById,
  getVisibleUsers,
  updateUserProfile,
  deleteUserById,
} from '../models/users.js';

export async function listUsers(req, res) {
  try {
    const { page, role, keyword } = req.query;

    if (page === undefined && role === undefined && keyword === undefined) {
      const users = await getVisibleUsers(req.user);
      return res.status(200).json(users);
    }

    if ([role, keyword].some(value => value !== undefined && typeof value !== 'string')) {
      return res.status(400).json({
        message: 'Provide only one value for each filter.',
      });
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

    const result = await getVisibleUsers(req.user, Number(requestedPage), {
      role: role?.trim(),
      keyword: keyword?.trim(),
    });

    return res.status(200).json(result);
  } catch (error) {
    console.error('Error fetching users:', error);
    return res.status(500).json({ message: 'Unable to load users.' });
  }
}

export async function updateUser(req, res) {
  const { id } = req.params;
  const isOwnAccount = req.user.id === id;

  if (!isOwnAccount && req.user.role !== 'admin') {
    return res.status(403).json({ message: 'Forbidden' });
  }

  if (!/^[a-f0-9]{24}$/i.test(id)) {
    return res.status(400).json({ message: 'Invalid user ID.' });
  }

  const { displayName, username, email } = req.body ?? {};
  const fields = [displayName, username, email];

  if (!fields.every(value => typeof value === 'string' && value.trim())) {
    return res.status(400).json({
      message: 'Display name, username and email are required.',
    });
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    return res.status(400).json({ message: 'Enter a valid email address.' });
  }

  try {
    const updated = await updateUserProfile(id, { displayName, username, email });

    if (!updated) {
      return res.status(404).json({ message: 'User not found.' });
    }

    if (isOwnAccount) {
      Object.assign(req.session.user, {
        displayName: updated.displayName,
        username: updated.username,
        email: updated.email,
      });
    }

    return res.status(200).json(updated);
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        message: 'That username or email is already in use.',
      });
    }

    console.error('Error updating user:', error.name);
    return res.status(500).json({ message: 'Unable to update user.' });
  }
}

export async function deleteUser(req, res, next) {
  const { id } = req.params;
  const isOwnAccount = req.user.id === id;

  if (!isOwnAccount && req.user.role !== 'admin') {
    return res.status(403).json({ message: 'Forbidden' });
  }

  if (!/^[a-f0-9]{24}$/i.test(id)) {
    return res.status(400).json({ message: 'Invalid user ID.' });
  }

  try {
    const result = await deleteUserById(id);

    if (result.deletedCount === 0) {
      return res.status(404).json({ message: 'User not found.' });
    }

    if (isOwnAccount) {
      return req.session.destroy(err => {
        if (err) return next(err);

        res.clearCookie('connect.sid', { path: '/' });
        return res.status(200).json({ signedOut: true });
      });
    }

    return res.status(200).json({ signedOut: false });
  } catch (error) {
    return next(error);
  }
}

export async function getUser(req, res, next) {
  const { id } = req.params;

  if (req.user.role !== 'admin' && req.user.id !== id) {
    return res.status(403).json({ message: 'Forbidden' });
  }

  if (!/^[a-f0-9]{24}$/i.test(id)) {
    return res.status(400).json({ message: 'Invalid user ID.' });
  }

  try {
    const user = await getUserProfileById(id);

    if (!user) {
      return res.status(404).json({ message: 'User not found.' });
    }

    return res.status(200).json(user);
  } catch (error) {
    return next(error);
  }
}