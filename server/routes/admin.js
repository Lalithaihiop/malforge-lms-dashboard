'use strict';

const express = require('express');
const router = express.Router();
const adminController = require('../controllers/adminController');
const { auth, isAdmin } = require('../middleware/auth');

// ── GET /api/admin/overview ──────────────────────────────────────────────────
// Aggregates platform-wide stats for the Admin Overview Dashboard.
// Protected: requires auth + admin role.
router.get('/overview', auth, isAdmin, adminController.getOverview);

module.exports = router;
