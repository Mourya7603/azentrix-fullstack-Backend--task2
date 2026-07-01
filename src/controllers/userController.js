const User = require('../models/User');
const Board = require('../models/Board');
const Card = require('../models/Card');

// Get all users (admin only)
exports.getAllUsers = async (req, res) => {
  try {
    const users = await User.find()
      .select('-password')
      .sort({ createdAt: -1 });

    res.json({
      success: true,
      count: users.length,
      users
    });
  } catch (error) {
    console.error('Error fetching users:', error);
    res.status(500).json({ message: 'Server error fetching users' });
  }
};

// Get a single user (admin only)
exports.getUser = async (req, res) => {
  try {
    const user = await User.findById(req.params.id)
      .select('-password')
      .populate('boards', 'name description');

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    res.json({
      success: true,
      user
    });
  } catch (error) {
    console.error('Error fetching user:', error);
    res.status(500).json({ message: 'Server error fetching user' });
  }
};

// Update user role (admin only)
exports.updateUserRole = async (req, res) => {
  try {
    const { role } = req.body;
    const user = await User.findById(req.params.id);
    
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Prevent changing own role
    if (user._id.toString() === req.user._id.toString()) {
      return res.status(400).json({ 
        message: 'You cannot change your own role' 
      });
    }

    if (!['admin', 'member'].includes(role)) {
      return res.status(400).json({ 
        message: 'Invalid role. Must be admin or member' 
      });
    }

    user.role = role;
    await user.save();

    res.json({
      success: true,
      message: 'User role updated successfully',
      user: {
        id: user._id,
        username: user.username,
        email: user.email,
        role: user.role
      }
    });
  } catch (error) {
    console.error('Error updating user role:', error);
    res.status(500).json({ message: 'Server error updating user role' });
  }
};

// Delete user (admin only)
exports.deleteUser = async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Prevent deleting own account
    if (user._id.toString() === req.user._id.toString()) {
      return res.status(400).json({ 
        message: 'You cannot delete your own account' 
      });
    }

    // Delete all boards owned by this user
    const ownedBoards = await Board.find({ owner: user._id });
    for (const board of ownedBoards) {
      await Card.deleteMany({ board: board._id });
    }
    await Board.deleteMany({ owner: user._id });

    // Remove user from all boards
    await Board.updateMany(
      { 'members.user': user._id },
      { $pull: { members: { user: user._id } } }
    );

    // Delete user
    await user.deleteOne();

    res.json({
      success: true,
      message: 'User deleted successfully'
    });
  } catch (error) {
    console.error('Error deleting user:', error);
    res.status(500).json({ message: 'Server error deleting user' });
  }
};

// Get user statistics (admin only)
exports.getUserStats = async (req, res) => {
  try {
    const totalUsers = await User.countDocuments();
    const totalBoards = await Board.countDocuments();
    const totalCards = await Card.countDocuments();
    const adminCount = await User.countDocuments({ role: 'admin' });
    const memberCount = await User.countDocuments({ role: 'member' });

    // Get recent users
    const recentUsers = await User.find()
      .select('-password')
      .sort({ createdAt: -1 })
      .limit(5);

    // Get board statistics
    const boardStats = await Board.aggregate([
      {
        $group: {
          _id: null,
          avgMembers: { $avg: { $size: '$members' } },
          totalBoards: { $sum: 1 }
        }
      }
    ]);

    res.json({
      success: true,
      stats: {
        totalUsers,
        totalBoards,
        totalCards,
        adminCount,
        memberCount,
        avgMembersPerBoard: boardStats[0]?.avgMembers || 0,
        recentUsers
      }
    });
  } catch (error) {
    console.error('Error fetching user stats:', error);
    res.status(500).json({ message: 'Server error fetching statistics' });
  }
};

// Get user's boards and cards
exports.getUserBoards = async (req, res) => {
  try {
    const userId = req.params.id || req.user._id;
    
    // Check if user is requesting their own data or is admin
    if (userId !== req.user._id.toString() && req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Access denied' });
    }

    const user = await User.findById(userId)
      .populate({
        path: 'boards',
        populate: {
          path: 'owner',
          select: 'username email'
        }
      });

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    res.json({
      success: true,
      boards: user.boards
    });
  } catch (error) {
    console.error('Error fetching user boards:', error);
    res.status(500).json({ message: 'Server error fetching user boards' });
  }
};