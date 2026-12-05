import bcrypt from 'bcrypt';
import User from './schemas/users.js';
import Role from './schemas/roles.js';

export async function createUser({ displayName, username, email, password }) {
  const customerRole = await Role.findOne({ name: 'customer' });

  if (!customerRole) {
    throw new Error('The customer role is missing.');
  }

  const passwordHash = await bcrypt.hash(password, 12);

  return User.create({
    displayName,
    username,
    email,
    passwordHash,
    role: customerRole._id,
  });
}

export async function findUserByEmail(email) {
  return User.findOne({ email: email.trim().toLowerCase() })
    .select('+passwordHash')
    .populate('role');
}

export async function verifyPassword(password, passwordHash) {
  return bcrypt.compare(password, passwordHash);
}

export async function getVisibleUsers(currentUser, page) {
  const filter = currentUser.role === 'admin'
    ? {}
    : { _id: currentUser.id };

  const query = User.find(filter)
    .select('_id displayName username email role')
    .populate('role', 'name -_id')
    .sort({ username: 1, _id: 1 })
    .lean();

  if (page === undefined) {
    return query;
  }

  const pageSize = 10;
  const totalUsers = await User.countDocuments(filter);
  const totalPages = Math.ceil(totalUsers / pageSize);
  const currentPage = Math.min(page, Math.max(1, totalPages));

  const users = await query
    .skip((currentPage - 1) * pageSize)
    .limit(pageSize);

  return { users, currentPage, totalPages, totalUsers };
}

export async function updateUserProfile(userId, { displayName, username, email }) {
  return User.findByIdAndUpdate(
    userId,
    { $set: { displayName, username, email } },
    { new: true, runValidators: true }
  )
    .select('_id displayName username email role')
    .populate('role', 'name -_id')
    .lean();
}

export async function deleteUserById(userId) {
  return User.deleteOne({ _id: userId });
}