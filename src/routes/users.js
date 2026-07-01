const express = require('express');
const { auth, isAdmin } = require('../middleware/auth');
const {
  getAllUsers,
  getUser,
  updateUserRole,
  deleteUser,
  getUserStats,
  getUserBoards
} = require('../controllers/userController');

const router = express.Router();

// All routes require authentication
router.use(auth);

// Admin only routes
router.get('/', isAdmin, getAllUsers);
router.get('/stats', isAdmin, getUserStats);
router.get('/:id', isAdmin, getUser);
router.put('/:id/role', isAdmin, updateUserRole);
router.delete('/:id', isAdmin, deleteUser);

// User's own boards (accessible by the user themselves)
router.get('/:id/boards', getUserBoards);

module.exports = router;