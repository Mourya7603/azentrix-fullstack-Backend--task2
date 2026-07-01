const Card = require('../models/Card');
const Board = require('../models/Board');
const User = require('../models/User');

// Get all cards for a board
exports.getCards = async (req, res) => {
  try {
    const { boardId } = req.params;
    
    // Check board access
    const board = await Board.findById(boardId);
    if (!board) {
      return res.status(404).json({ message: 'Board not found' });
    }

    const hasAccess = board.owner.toString() === req.user._id.toString() ||
      board.members.some(m => m.user.toString() === req.user._id.toString());
    
    if (!hasAccess) {
      return res.status(403).json({ message: 'Access denied to this board' });
    }

    const cards = await Card.find({ 
      board: boardId,
      isArchived: false
    })
    .populate('assignee', 'username email')
    .populate('createdBy', 'username email')
    .sort({ order: 1, createdAt: 1 });

    res.json({
      success: true,
      count: cards.length,
      cards
    });
  } catch (error) {
    console.error('Error fetching cards:', error);
    res.status(500).json({ message: 'Server error fetching cards' });
  }
};

// Get a single card
exports.getCard = async (req, res) => {
  try {
    const card = await Card.findById(req.params.id)
      .populate('assignee', 'username email')
      .populate('createdBy', 'username email')
      .populate('board', 'name');

    if (!card) {
      return res.status(404).json({ message: 'Card not found' });
    }

    // Check access to the board
    const board = await Board.findById(card.board);
    const hasAccess = board.owner.toString() === req.user._id.toString() ||
      board.members.some(m => m.user.toString() === req.user._id.toString());

    if (!hasAccess) {
      return res.status(403).json({ message: 'Access denied' });
    }

    res.json({
      success: true,
      card
    });
  } catch (error) {
    console.error('Error fetching card:', error);
    res.status(500).json({ message: 'Server error fetching card' });
  }
};

// Create a new card
exports.createCard = async (req, res) => {
  try {
    const { title, description, column, board, assignee, dueDate, priority, labels } = req.body;
    
    if (!title || !board) {
      return res.status(400).json({ 
        message: 'Title and board are required' 
      });
    }

    // Check board access
    const boardDoc = await Board.findById(board);
    if (!boardDoc) {
      return res.status(404).json({ message: 'Board not found' });
    }

    const hasAccess = boardDoc.owner.toString() === req.user._id.toString() ||
      boardDoc.members.some(m => m.user.toString() === req.user._id.toString());
    
    if (!hasAccess) {
      return res.status(403).json({ message: 'Access denied' });
    }

    // If assignee is provided, check if they are a member
    if (assignee) {
      const isMember = boardDoc.owner.toString() === assignee ||
        boardDoc.members.some(m => m.user.toString() === assignee);
      
      if (!isMember) {
        return res.status(400).json({ 
          message: 'Assignee must be a member of the board' 
        });
      }
    }

    // Get the highest order for the column
    const maxOrder = await Card.findOne({ board, column })
      .sort({ order: -1 })
      .select('order');
    
    const order = maxOrder ? maxOrder.order + 1 : 0;

    const card = new Card({
      title,
      description: description || '',
      column: column || 'todo',
      board,
      assignee: assignee || null,
      dueDate: dueDate || null,
      priority: priority || 'medium',
      labels: labels || [],
      createdBy: req.user._id,
      order
    });

    await card.save();
    
    const populatedCard = await Card.findById(card._id)
      .populate('assignee', 'username email')
      .populate('createdBy', 'username email');

    // Emit socket event
    const io = require('../socket/socketHandler').getIo();
    io.to(`board-${board}`).emit('card-created', {
      boardId: board,
      card: populatedCard
    });

    res.status(201).json({
      success: true,
      message: 'Card created successfully',
      card: populatedCard
    });
  } catch (error) {
    console.error('Error creating card:', error);
    res.status(500).json({ message: 'Server error creating card' });
  }
};

// Update a card
exports.updateCard = async (req, res) => {
  try {
    const { title, description, column, assignee, dueDate, priority, labels } = req.body;
    const card = await Card.findById(req.params.id);
    
    if (!card) {
      return res.status(404).json({ message: 'Card not found' });
    }

    // Check if user has permission (using middleware)
    // But we also need to check board membership for assignee changes
    if (assignee) {
      const board = await Board.findById(card.board);
      const isMember = board.owner.toString() === assignee ||
        board.members.some(m => m.user.toString() === assignee);
      
      if (!isMember) {
        return res.status(400).json({ 
          message: 'Assignee must be a member of the board' 
        });
      }
    }

    // Update fields
    if (title) card.title = title;
    if (description !== undefined) card.description = description;
    if (column) card.column = column;
    if (assignee !== undefined) card.assignee = assignee || null;
    if (dueDate !== undefined) card.dueDate = dueDate || null;
    if (priority) card.priority = priority;
    if (labels) card.labels = labels;

    await card.save();
    
    const populatedCard = await Card.findById(card._id)
      .populate('assignee', 'username email')
      .populate('createdBy', 'username email');

    // Emit socket event
    const io = require('../socket/socketHandler').getIo();
    io.to(`board-${card.board}`).emit('card-updated', {
      boardId: card.board,
      card: populatedCard
    });

    res.json({
      success: true,
      message: 'Card updated successfully',
      card: populatedCard
    });
  } catch (error) {
    console.error('Error updating card:', error);
    res.status(500).json({ message: 'Server error updating card' });
  }
};

// Delete a card
exports.deleteCard = async (req, res) => {
  try {
    const card = await Card.findById(req.params.id);
    
    if (!card) {
      return res.status(404).json({ message: 'Card not found' });
    }

    const boardId = card.board;
    await card.deleteOne();

    // Emit socket event
    const io = require('../socket/socketHandler').getIo();
    io.to(`board-${boardId}`).emit('card-deleted', {
      boardId,
      cardId: req.params.id
    });

    res.json({
      success: true,
      message: 'Card deleted successfully'
    });
  } catch (error) {
    console.error('Error deleting card:', error);
    res.status(500).json({ message: 'Server error deleting card' });
  }
};

// Move card to different column
exports.moveCard = async (req, res) => {
  try {
    const { column, position } = req.body;
    const card = await Card.findById(req.params.id);
    
    if (!card) {
      return res.status(404).json({ message: 'Card not found' });
    }

    if (!column) {
      return res.status(400).json({ message: 'Target column is required' });
    }

    const oldColumn = card.column;
    const boardId = card.board;

    // Update card position
    card.column = column;
    card.order = position !== undefined ? position : card.order;
    await card.save();

    // Reorder cards in both columns
    if (oldColumn !== column) {
      // Update orders in both columns
      await Card.updateMany(
        { board: boardId, column: oldColumn, order: { $gt: card.order } },
        { $inc: { order: -1 } }
      );
    }

    const populatedCard = await Card.findById(card._id)
      .populate('assignee', 'username email')
      .populate('createdBy', 'username email');

    // Emit socket event
    const io = require('../socket/socketHandler').getIo();
    io.to(`board-${boardId}`).emit('card-moved', {
      boardId,
      cardId: card._id,
      fromColumn: oldColumn,
      toColumn: column,
      card: populatedCard
    });

    res.json({
      success: true,
      message: 'Card moved successfully',
      card: populatedCard
    });
  } catch (error) {
    console.error('Error moving card:', error);
    res.status(500).json({ message: 'Server error moving card' });
  }
};

// Archive card
exports.archiveCard = async (req, res) => {
  try {
    const card = await Card.findById(req.params.id);
    
    if (!card) {
      return res.status(404).json({ message: 'Card not found' });
    }

    card.isArchived = !card.isArchived;
    await card.save();

    // Emit socket event
    const io = require('../socket/socketHandler').getIo();
    io.to(`board-${card.board}`).emit('card-archived', {
      boardId: card.board,
      cardId: card._id,
      isArchived: card.isArchived
    });

    res.json({
      success: true,
      message: `Card ${card.isArchived ? 'archived' : 'unarchived'} successfully`,
      isArchived: card.isArchived
    });
  } catch (error) {
    console.error('Error archiving card:', error);
    res.status(500).json({ message: 'Server error archiving card' });
  }
};