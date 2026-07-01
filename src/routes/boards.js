const express = require('express');
const { auth, canModifyBoard } = require('../middleware/auth');
const {
  getBoards,
  createBoard,
  getBoard,
  updateBoard,
  deleteBoard,
  archiveBoard,
  addMember,
  removeMember,
  updateMemberRole
} = require('../controllers/boardController');

const router = express.Router();

// All routes require authentication
router.use(auth);

// Board CRUD operations
router.get('/', getBoards);
router.post('/', createBoard);
router.get('/:id', getBoard);
router.put('/:id', canModifyBoard, updateBoard);
router.delete('/:id', canModifyBoard, deleteBoard);
router.patch('/:id/archive', canModifyBoard, archiveBoard);

// Member management routes
router.post('/:id/members', canModifyBoard, addMember);
router.delete('/:id/members/:userId', canModifyBoard, removeMember);
router.patch('/:id/members', canModifyBoard, updateMemberRole);

module.exports = router;