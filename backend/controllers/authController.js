const jwt = require('jsonwebtoken');
const env = require('../config/env');
const User = require('../models/User');
const { asyncHandler } = require('../middleware/errorMiddleware');

const publicUser = (u) => ({ id: u._id, name: u.name, email: u.email, role: u.role });

exports.login = asyncHandler(async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ message: 'Email and password are required' });

  const user = await User.findOne({ email: String(email).toLowerCase() }).select('+passwordHash');
  if (!user || !(await user.verifyPassword(password))) {
    return res.status(401).json({ message: 'Invalid email or password' });
  }
  const token = jwt.sign({ id: user._id }, env.jwtSecret, { expiresIn: env.jwtExpiresIn });
  res.json({ token, user: publicUser(user) });
});

exports.me = asyncHandler(async (req, res) => res.json({ user: publicUser(req.user) }));

/** Creates the first admin from ADMIN_EMAIL / ADMIN_PASSWORD when there are no users yet. */
exports.seedAdmin = async () => {
  if (await User.countDocuments()) return;
  const { email, password, name } = env.admin;
  if (!email || !password) {
    console.warn('No users exist and ADMIN_EMAIL / ADMIN_PASSWORD are not set - you will not be able to log in.');
    return;
  }
  await User.create({ name, email, passwordHash: await User.hashPassword(password), role: 'admin' });
  console.log(`Seeded admin user ${email}`);
};
