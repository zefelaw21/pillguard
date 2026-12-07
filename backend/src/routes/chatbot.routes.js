const express = require('express');
const { body } = require('express-validator');
const router = express.Router();
const prisma = require('../config/database');
const { chat, getProviderInfo } = require('../ai/chatbot/chatbotService');
const { authenticate } = require('../middleware/auth');
const { success, error } = require('../utils/apiResponse');
const validate = require('../middleware/validate');

router.use(authenticate);

// GET /api/chatbot/provider  — which AI provider is active
router.get('/provider', (req, res) => {
  const info = getProviderInfo();
  return success(res, info);
});

// POST /api/chatbot/message
router.post(
  '/message',
  [body('message').trim().notEmpty().withMessage('Message is required')],
  validate,
  async (req, res) => {
    const { message, conversationId } = req.body;
    try {
      const result = await chat({ user: req.user, conversationId, message });
      return success(res, result);
    } catch (err) {
      // Surface AI provider errors clearly
      if (err.message.includes('API_KEY') || err.message.includes('AI_PROVIDER')) {
        return error(res, err.message, 503);
      }
      throw err;
    }
  }
);

// GET /api/chatbot/conversations
router.get('/conversations', async (req, res) => {
  const conversations = await prisma.chatConversation.findMany({
    where: { userId: req.user.id },
    orderBy: { updatedAt: 'desc' },
    take: 20,
  });
  return success(res, conversations);
});

// GET /api/chatbot/conversations/:id
router.get('/conversations/:id', async (req, res) => {
  const conversation = await prisma.chatConversation.findUnique({
    where: { id: req.params.id },
    include: { messages: { orderBy: { createdAt: 'asc' } } },
  });
  if (!conversation || conversation.userId !== req.user.id) {
    return res.status(404).json({ success: false, message: 'Conversation not found' });
  }
  return success(res, conversation);
});

// DELETE /api/chatbot/conversations/:id
router.delete('/conversations/:id', async (req, res) => {
  const conversation = await prisma.chatConversation.findUnique({
    where: { id: req.params.id },
  });
  if (!conversation || conversation.userId !== req.user.id) {
    return res.status(404).json({ success: false, message: 'Conversation not found' });
  }
  await prisma.chatConversation.delete({ where: { id: req.params.id } });
  return success(res, null, 'Conversation deleted');
});

module.exports = router;
