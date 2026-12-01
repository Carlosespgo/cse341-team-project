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

export async function getVisibleUsers(currentUser) {
  const filter = currentUser.role === 'admin'
    ? {}
    : { _id: currentUser.id };

  return User.find(filter)
    .select('_id displayName username email role')
    .populate('role', 'name -_id')
    .sort({ displayName: 1, _id: 1 })
    .lean();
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