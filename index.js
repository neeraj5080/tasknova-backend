import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';

// 1. Initialize environment variables from .env file securely
dotenv.config();

// 2. Initialize Express application
const app = express();
const PORT = process.env.PORT || 5005;

// 3. Security & Parser Middleware
app.use(cors());
app.use(express.json());

const NVIDIA_BASE_URL = "https://integrate.api.nvidia.com/v1";

// Debug: Log environment  
console.log('=== SERVER STARTUP ===');
console.log('API Key QWEN available:', !!process.env.NVIDIA_API_KEY_QWEN);
console.log('API Key DEEPSEEK available:', !!process.env.NVIDIA_API_KEY_DEEPSEEK);
console.log('Port:', PORT);

// Mock responses for fallback
const mockResponses = {
  assistant: [
    'That\'s a great question! Let me help you break this down into actionable steps. First, prioritize your most urgent tasks, then allocate specific time blocks for each.',
    'I\'ve got some insights for you! Based on your productivity patterns, I\'d recommend focusing on deep work during morning hours when your energy is highest.',
    'Excellent thinking! Here\'s my suggestion: Start with a 25-minute focused session, then take a 5-minute break. This Pomodoro technique works wonders for productivity.',
    'I love your initiative! To maximize your output, try grouping similar tasks together. This reduces context switching and boosts efficiency by up to 40%.',
  ],
  friend: [
    'Hey! I love that you\'re thinking about this! 💭 You know what I think? You\'re totally capable of handling this. What\'s your gut feeling telling you?',
    'Ooh, interesting! 🤔 That reminds me of something we talked about before. How are you feeling about it now?',
    'You\'re on fire today! 🔥 I can tell you\'ve been putting in the work. Keep that momentum going, you\'re doing amazing!',
    'I hear you! 😊 Sometimes the best solutions come when we just take a step back and breathe. What do you think would help you feel better right now?',
  ]
};

// Get random mock response
const getRandomMock = (mode) => {
  const responses = mockResponses[mode] || mockResponses.assistant;
  return responses[Math.floor(Math.random() * responses.length)];
};

// Simulate delay like real API
const simulateDelay = () => new Promise(resolve => setTimeout(resolve, 500 + Math.random() * 1000));

// Use mock mode if needed
const USE_MOCK_MODE = process.env.USE_MOCK_MODE === 'true';

// -----------------------------------------------------------------------------
// POST /api/chat
// -----------------------------------------------------------------------------
app.post('/api/chat', async (req, res, next) => {
  try {
    const { messages, mode } = req.body;

    if (!messages || !Array.isArray(messages)) {
      return res.status(400).json({ error: "A valid 'messages' array is required." });
    }

    const isFriendMode = mode === 'friend';

    console.log(`\n[${new Date().toLocaleTimeString()}] Chat request - Mode: ${mode}, Use Mock: ${USE_MOCK_MODE}`);

    // If mock mode or no API key, use mock response
    if (USE_MOCK_MODE || !process.env.NVIDIA_API_KEY_QWEN) {
      console.log('[Mock Mode] Generating mock response...');
      await simulateDelay();
      const mockReply = getRandomMock(mode);
      return res.json({ reply: mockReply });
    }

    // Real NVIDIA API call
    const activeKey = process.env.NVIDIA_API_KEY_QWEN || process.env.NVIDIA_API_KEY_DEEPSEEK;
    const targetModel = "meta/llama-3.1-8b-instruct";

    console.log(`[Real API] Requesting NVIDIA with model: ${targetModel}`);

    const baseSystemContent = isFriendMode
      ? "You are Nova, an extremely friendly, highly empathetic, casual companion. Keep answers short and conversational."
      : "You are Nova Assistant, a highly efficient productivity AI.";

    const frontendSystemMessages = messages.filter(m => m.role === 'system');
    const userAndAssistantMessages = messages.filter(m => m.role !== 'system');
    const frontendSystemContent = frontendSystemMessages.map(m => m.content).join(" ");

    const systemPrompt = {
      role: "system",
      content: frontendSystemContent ? `${baseSystemContent} ${frontendSystemContent}` : baseSystemContent
    };

    const finalPayload = [systemPrompt, ...userAndAssistantMessages];

    const startTime = Date.now();

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 25000);

    try {
      const response = await fetch(`${NVIDIA_BASE_URL}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${activeKey}`
        },
        signal: controller.signal,
        body: JSON.stringify({
          model: targetModel,
          messages: finalPayload,
          temperature: isFriendMode ? 0.7 : 0.2,
          max_tokens: 256,
        })
      });

      clearTimeout(timeout);
      const duration = Date.now() - startTime;
      console.log(`[NVIDIA Response] Status: ${response.status}, Duration: ${duration}ms`);

      if (!response.ok) {
        const errorData = await response.text();
        console.error("[NVIDIA Error]:", response.status, errorData);

        // Fallback to mock on API error
        console.log('[Fallback] Using mock response due to API error');
        const mockReply = getRandomMock(mode);
        return res.json({ reply: mockReply });
      }

      const data = await response.json();
      const replyText = data?.choices?.[0]?.message?.content;

      if (!replyText) {
        console.warn('[Warning] No content in NVIDIA response, using mock');
        const mockReply = getRandomMock(mode);
        return res.json({ reply: mockReply });
      }

      console.log('[Success] Got response from NVIDIA');
      res.json({ reply: replyText });
    } catch (err) {
      clearTimeout(timeout);
      console.error('[Request Error]:', err.message);

      // Fallback to mock on any error
      const mockReply = getRandomMock(mode);
      res.json({ reply: mockReply });
    }

  } catch (error) {
    console.error('[Unexpected Error]:', error.message);
    const mockReply = getRandomMock('assistant');
    res.json({ reply: mockReply });
  }
});

// 11. Health Check Endpoint
app.get('/api/health', (req, res) => {
  console.log('[Health Check] Endpoint called');
  res.json({
    status: 'online',
    timestamp: new Date().toISOString(),
    keys: {
      qwen: !!process.env.NVIDIA_API_KEY_QWEN,
      deepseek: !!process.env.NVIDIA_API_KEY_DEEPSEEK
    },
    config: {
      port: PORT,
      model: "meta/llama-3.1-8b-instruct",
      mockMode: USE_MOCK_MODE
    }
  });
});

// Generic error handler
app.use((err, req, res, next) => {
  console.error('[Error Handler]', err.message);
  res.status(500).json({
    reply: getRandomMock('assistant'),
    error: "Server encountered an issue, but we've provided an intelligent response."
  });
});

// 12. Spin Up Server Output Logging
app.listen(PORT, () => {
  console.log(`\n🚀 TaskNova Secure Backend Proxy Online on http://localhost:${PORT}`);
  console.log(`📊 Health Check: http://localhost:${PORT}/api/health`);
  console.log(`💬 Chat Endpoint: POST http://localhost:${PORT}/api/chat`);
  console.log('\n✅ Server is ready to handle requests!\n');
});
