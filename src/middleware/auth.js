const jwt = require('jsonwebtoken');
const User = require('../models/User');

const auth = async (req, res, next) => {
  try {
    const token = req.header('Authorization')?.replace('Bearer ', '');
    
    if (!token) {
      return res.status(401).json({ message: 'Authentication required. Please log in.' });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(decoded.id)
      .select('-password')
      .populate('boards');

    if (!user) {
      return res.status(401).json({ message: 'User not found. Please log in again.' });
    }

    req.user = user;
    req.token = token;
    next();
  } catch (error) {
    if (error.name === 'JsonWebTokenError') {
      return res.status(401).json({ message: 'Invalid token. Please log in again.' });
    }
    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({ message: 'Token expired. Please log in again.' });
    }
    res.status(401).json({ message: 'Authentication failed. Please log in.' });
  }
};

const isAdmin = async (req, res, next) => {
  try {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Admin access required' });
    }
    next();
  } catch (error) {
    res.status(403).json({ message: 'Admin access required' });
  }
};

const canModifyCard = async (req, res, next) => {
  try {
    const Card = require('../models/Card');
    const card = await Card.findById(req.params.id).populate('board');
    
    if (!card) {
      return res.status(404).json({ message: 'Card not found' });
    }

    // Check if user has permission
    const isCreator = card.createdBy.toString() === req.user._id.toString();
    const isAssignee = card.assignee?.toString() === req.user._id.toString();
    const isAdmin = req.user.role === 'admin';
    
    // Check board membership for additional permissions
    const board = card.board;
    const isBoardOwner = board.owner.toString() === req.user._id.toString();
    const isBoardAdmin = board.members.some(m => 
      m.user.toString() === req.user._id.toString() && m.role === 'admin'
    );
    const isBoardEditor = board.members.some(m => 
      m.user.toString() === req.user._id.toString() && m.role === 'editor'
    );

    if (isAdmin || isCreator || isAssignee || isBoardOwner || isBoardAdmin || isBoardEditor) {
      req.card = card;
      next();
    } else {
      res.status(403).json({ 
        message: 'You do not have permission to modify this card' 
      });
    }
  } catch (error) {
    console.error('Auth middleware error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

const canModifyBoard = async (req, res, next) => {
  try {
    const Board = require('../models/Board');
    const board = await Board.findById(req.params.id);
    
    if (!board) {
      return res.status(404).json({ message: 'Board not found' });
    }

    const isOwner = board.owner.toString() === req.user._id.toString();
    const isAdmin = req.user.role === 'admin';
    const isBoardAdmin = board.members.some(m => 
      m.user.toString() === req.user._id.toString() && m.role === 'admin'
    );

    if (isOwner || isAdmin || isBoardAdmin) {
      req.board = board;
      next();
    } else {
      res.status(403).json({ 
        message: 'You do not have permission to modify this board' 
      });
    }
  } catch (error) {
    console.error('Auth middleware error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

module.exports = { auth, isAdmin, canModifyCard, canModifyBoard };