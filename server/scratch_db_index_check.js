'use strict';
require('dotenv').config();
const mongoose = require('mongoose');
const User = require('./models/User');

mongoose.connect(process.env.MONGO_URI).then(async () => {
  const usersWithTokens = await User.find({ passwordResetToken: { $ne: null } })
    .select('+passwordResetToken +passwordResetExpires email');
  console.log('Users with active reset tokens:', usersWithTokens.length);
  if (usersWithTokens.length > 0) {
    usersWithTokens.forEach(u => {
      const isExpired = u.passwordResetExpires && u.passwordResetExpires < new Date();
      console.log('  User:', u.email, '| Expired:', isExpired, '| Expires:', u.passwordResetExpires);
    });
  }

  // Also verify the index query performance (no index = full scan)
  const explain = await User.find({
    passwordResetToken: 'somehashvalue',
    passwordResetExpires: { $gt: new Date() },
  }).explain('executionStats');
  const stage = explain.executionStats;
  console.log('\nQuery execution stage:', JSON.stringify(explain.queryPlanner?.winningPlan?.stage || 'N/A'));
  console.log('Docs examined:', stage?.totalDocsExamined);
  console.log('Docs returned:', stage?.totalDocsReturned);
  console.log('Index used:', JSON.stringify(explain.queryPlanner?.winningPlan?.inputStage?.stage || 'COLLSCAN'));

  process.exit(0);
}).catch(e => { console.error(e.message); process.exit(1); });
