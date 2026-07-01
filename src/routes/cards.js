const express = require('express');
const { auth, canModifyCard } = require('../middleware/auth');
const {
  getCards,
  getCard,
  createCard,
  updateCard,
  deleteCard,
  moveCard,
  archiveCard
} = require('../controllers/cardController');

const router = express.Router();

// All routes require authentication
router.use(auth);

// Card operations
router.get('/board/:boardId', getCards);
router.get('/:id', getCard);
router.post('/', createCard);
router.put('/:id', canModifyCard, updateCard);
router.delete('/:id', canModifyCard, deleteCard);
router.patch('/:id/move', canModifyCard, moveCard);
router.patch('/:id/archive', canModifyCard, archiveCard);

module.exports = router;