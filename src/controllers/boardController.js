const Board = require('../models/Board');
const User = require('../models/User');
const Card = require('../models/Card');

// Get all boards for current user
exports.getBoards = async (req, res) => {
  try {
    const boards = await Board.find({
      $or: [
        { owner: req.user._id },
        { 'members.user': req.user._id }
      ],
      isArchived: false
    })
    .populate('owner', 'username email')
    .populate('members.user', 'username email')
    .sort({ createdAt: -1 });

    res.json({
      success: true,
      count: boards.length,
      boards
    });
  } catch (error) {
    console.error('Error fetching boards:', error);
    res.status(500).json({ message: 'Server error fetching boards' });
  }
};

// Create a new board
exports.createBoard = async (req, res) => {
  try {
    const { name, description, members } = req.body;

    if (!name) {
      return res.status(400).json({ message: 'Board name is required' });
    }

    const board = new Board({
      name,
      description: description || '',
      owner: req.user._id,
      members: [
        { 
          user: req.user._id, 
          role: 'admin'
        },
        ...(members || []).map(m => ({
          user: m.user,
          role: m.role || 'viewer'
        }))
      ]
    });

    await board.save();
    
    // Add board to all members
    const allMemberIds = [req.user._id, ...(members || []).map(m => m.user)];
    await User.updateMany(
      { _id: { $in: allMemberIds } },
      { $push: { boards: board._id } }
    );

    const populatedBoard = await Board.findById(board._id)
      .populate('owner', 'username email')
      .populate('members.user', 'username email');

    res.status(201).json({
      success: true,
      message: 'Board created successfully',
      board: populatedBoard
    });
  } catch (error) {
    console.error('Error creating board:', error);
    res.status(500).json({ message: 'Server error creating board' });
  }
};

// Get a specific board
exports.getBoard = async (req, res) => {
  try {
    const board = await Board.findById(req.params.id)
      .populate('owner', 'username email')
      .populate('members.user', 'username email');
    
    if (!board) {
      return res.status(404).json({ message: 'Board not found' });
    }

    // Check if user has access
    const hasAccess = board.owner._id.toString() === req.user._id.toString() ||
      board.members.some(m => m.user._id.toString() === req.user._id.toString());
    
    if (!hasAccess) {
      return res.status(403).json({ message: 'Access denied to this board' });
    }

    res.json({
      success: true,
      board
    });
  } catch (error) {
    console.error('Error fetching board:', error);
    res.status(500).json({ message: 'Server error fetching board' });
  }
};

// Update board
exports.updateBoard = async (req, res) => {
  try {
    const { name, description, members } = req.body;
    const board = await Board.findById(req.params.id);
    
    if (!board) {
      return res.status(404).json({ message: 'Board not found' });
    }

    // Check if user has permission
    const isOwner = board.owner.toString() === req.user._id.toString();
    const isAdmin = board.members.some(m => 
      m.user.toString() === req.user._id.toString() && m.role === 'admin'
    );

    if (!isOwner && !isAdmin) {
      return res.status(403).json({ message: 'Access denied to update this board' });
    }

    // Update fields
    if (name) board.name = name;
    if (description !== undefined) board.description = description;
    
    if (members) {
      board.members = members.map(m => ({
        user: m.user,
        role: m.role || 'viewer',
        addedAt: new Date()
      }));
    }

    await board.save();

    const populatedBoard = await Board.findById(board._id)
      .populate('owner', 'username email')
      .populate('members.user', 'username email');

    res.json({
      success: true,
      message: 'Board updated successfully',
      board: populatedBoard
    });
  } catch (error) {
    console.error('Error updating board:', error);
    res.status(500).json({ message: 'Server error updating board' });
  }
};

// Delete board
exports.deleteBoard = async (req, res) => {
  try {
    const board = await Board.findById(req.params.id);
    
    if (!board) {
      return res.status(404).json({ message: 'Board not found' });
    }

    // Only board owner can delete
    if (board.owner.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Only board owner can delete this board' });
    }

    // Delete all cards in the board
    await Card.deleteMany({ board: board._id });

    // Remove board from all users
    await User.updateMany(
      { boards: board._id },
      { $pull: { boards: board._id } }
    );

    await board.deleteOne();

    res.json({
      success: true,
      message: 'Board deleted successfully'
    });
  } catch (error) {
    console.error('Error deleting board:', error);
    res.status(500).json({ message: 'Server error deleting board' });
  }
};

// Archive board
exports.archiveBoard = async (req, res) => {
  try {
    const board = await Board.findById(req.params.id);
    
    if (!board) {
      return res.status(404).json({ message: 'Board not found' });
    }

    // Check permission
    const isOwner = board.owner.toString() === req.user._id.toString();
    const isAdmin = board.members.some(m => 
      m.user.toString() === req.user._id.toString() && m.role === 'admin'
    );

    if (!isOwner && !isAdmin) {
      return res.status(403).json({ message: 'Access denied' });
    }

    board.isArchived = !board.isArchived;
    await board.save();

    res.json({
      success: true,
      message: `Board ${board.isArchived ? 'archived' : 'unarchived'} successfully`,
      isArchived: board.isArchived
    });
  } catch (error) {
    console.error('Error archiving board:', error);
    res.status(500).json({ message: 'Server error archiving board' });
  }
};

// Add member to board
exports.addMember = async (req, res) => {
  try {
    const { userId, role } = req.body;
    const board = await Board.findById(req.params.id);
    
    if (!board) {
      return res.status(404).json({ message: 'Board not found' });
    }

    // Check if user is owner or admin
    const isOwner = board.owner.toString() === req.user._id.toString();
    const isAdmin = board.members.some(m => 
      m.user.toString() === req.user._id.toString() && m.role === 'admin'
    );

    if (!isOwner && !isAdmin) {
      return res.status(403).json({ message: 'Only board admins can add members' });
    }

    // Check if user exists
    const userToAdd = await User.findById(userId);
    if (!userToAdd) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Check if already a member
    const alreadyMember = board.members.some(m => 
      m.user.toString() === userId
    );
    if (alreadyMember) {
      return res.status(400).json({ message: 'User is already a member' });
    }

    // Add member
    board.members.push({
      user: userId,
      role: role || 'viewer'
    });
    await board.save();

    // Add board to user's boards
    await User.findByIdAndUpdate(userId, {
      $push: { boards: board._id }
    });

    const populatedBoard = await Board.findById(board._id)
      .populate('owner', 'username email')
      .populate('members.user', 'username email');

    res.json({
      success: true,
      message: 'Member added successfully',
      board: populatedBoard
    });
  } catch (error) {
    console.error('Error adding member:', error);
    res.status(500).json({ message: 'Server error adding member' });
  }
};

// Remove member from board
exports.removeMember = async (req, res) => {
  try {
    const { userId } = req.params;
    const board = await Board.findById(req.params.id);
    
    if (!board) {
      return res.status(404).json({ message: 'Board not found' });
    }

    // Check if user is owner or admin
    const isOwner = board.owner.toString() === req.user._id.toString();
    const isAdmin = board.members.some(m => 
      m.user.toString() === req.user._id.toString() && m.role === 'admin'
    );

    if (!isOwner && !isAdmin) {
      return res.status(403).json({ message: 'Only board admins can remove members' });
    }

    // Cannot remove owner
    if (board.owner.toString() === userId) {
      return res.status(400).json({ message: 'Cannot remove board owner' });
    }

    // Remove member
    board.members = board.members.filter(m => 
      m.user.toString() !== userId
    );
    await board.save();

    // Remove board from user's boards
    await User.findByIdAndUpdate(userId, {
      $pull: { boards: board._id }
    });

    const populatedBoard = await Board.findById(board._id)
      .populate('owner', 'username email')
      .populate('members.user', 'username email');

    res.json({
      success: true,
      message: 'Member removed successfully',
      board: populatedBoard
    });
  } catch (error) {
    console.error('Error removing member:', error);
    res.status(500).json({ message: 'Server error removing member' });
  }
};

// Update member role
exports.updateMemberRole = async (req, res) => {
  try {
    const { userId, role } = req.body;
    const board = await Board.findById(req.params.id);
    
    if (!board) {
      return res.status(404).json({ message: 'Board not found' });
    }

    // Check if user is owner or admin
    const isOwner = board.owner.toString() === req.user._id.toString();
    const isAdmin = board.members.some(m => 
      m.user.toString() === req.user._id.toString() && m.role === 'admin'
    );

    if (!isOwner && !isAdmin) {
      return res.status(403).json({ message: 'Only board admins can update member roles' });
    }

    // Cannot update owner's role
    if (board.owner.toString() === userId) {
      return res.status(400).json({ message: 'Cannot change board owner role' });
    }

    // Update role
    const member = board.members.find(m => m.user.toString() === userId);
    if (!member) {
      return res.status(404).json({ message: 'Member not found' });
    }

    member.role = role || 'viewer';
    await board.save();

    const populatedBoard = await Board.findById(board._id)
      .populate('owner', 'username email')
      .populate('members.user', 'username email');

    res.json({
      success: true,
      message: 'Member role updated successfully',
      board: populatedBoard
    });
  } catch (error) {
    console.error('Error updating member role:', error);
    res.status(500).json({ message: 'Server error updating member role' });
  }
};