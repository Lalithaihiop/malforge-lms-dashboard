'use strict';
// Read-only DB integrity inspection for User <-> Profile linkage.
require('dotenv').config();
const mongoose = require('mongoose');
const User = require('./models/User');
const Profile = require('./models/Profile');

(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  const idx = await Profile.collection.indexes();
  console.log('Profile indexes:', JSON.stringify(idx.map(i => ({ key: i.key, unique: !!i.unique, name: i.name }))));
  const dups = await Profile.aggregate([
    { $group: { _id: '$user', n: { $sum: 1 } } }, { $match: { n: { $gt: 1 } } },
  ]);
  console.log('Duplicate profiles (same user):', dups.length);
  const orphans = await Profile.aggregate([
    { $lookup: { from: 'users', localField: 'user', foreignField: '_id', as: 'u' } },
    { $match: { u: { $size: 0 } } }, { $project: { _id: 1, user: 1 } },
  ]);
  console.log('Orphan profiles (no user):', orphans.length);
  const missing = await User.aggregate([
    { $lookup: { from: 'profiles', localField: '_id', foreignField: 'user', as: 'p' } },
    { $match: { p: { $size: 0 } } }, { $project: { _id: 1, email: 1, role: 1, isActive: 1 } },
  ]);
  console.log('Users without profile:', missing.length, JSON.stringify(missing.slice(0, 10)));
  console.log('Totals: users=%d profiles=%d', await User.countDocuments(), await Profile.countDocuments());
  await mongoose.disconnect();
})().catch(e => { console.error(e); process.exit(1); });
