const prisma = require('../../config/database');
const { getLatestPredictions, getShortageRiskRanking } = require('../forecasting/predictionService');
const { analyzeExpiryRisk } = require('../recommendations/expiryAnalysis');
const { getPurchaseRecommendations } = require('../recommendations/purchaseRecommendations');
const { getRedistributionOpportunities } = require('../redistribution/redistributionEngine');

// ── Provider ──────────────────────────────────────────────────
const getProvider = () => {
  const provider = (process.env.AI_PROVIDER || 'groq').toLowerCase();
  if (!['openai', 'gemini', 'groq'].includes(provider)) {
    throw new Error('AI_PROVIDER must be openai, gemini, or groq');
  }
  return provider;
};

// ── Intent detection — only fetch extra data when asked ──────
const detectIntent = (message) => {
  const m = message.toLowerCase();
  return {
    wantsSales:    /sold|sales|daily|weekly|monthly|how many|amount|quantity sold|revenue|dispensed/.test(m),
    wantsRegister: /register|batch|new stock|received|added|purchased|restocked/.test(m),
    wantsTransfer: /transfer|sent|distributed|moved/.test(m),
  };
};

// ── Sales data — only queried on demand ──────────────────────
const gatherSalesData = async (pharmacyId, message) => {
  const now = new Date();
  const startOfToday = new Date(now); startOfToday.setHours(0, 0, 0, 0);
  const startOfWeek  = new Date(now); startOfWeek.setDate(now.getDate() - 7);
  const startOfMonth = new Date(now); startOfMonth.setDate(1); startOfMonth.setHours(0, 0, 0, 0);

  const where = { ...(pharmacyId && { pharmacyId }) };

  // Check if user asked about a specific medicine
  const m = message.toLowerCase();

  // Daily sales (today)
  const dailySales = await prisma.dailySale.groupBy({
    by: ['medicineId'],
    where: { ...where, saleDate: { gte: startOfToday } },
    _sum: { quantity: true },
    orderBy: { _sum: { quantity: 'desc' } },
    take: 10,
  });

  // Weekly sales (last 7 days)
  const weeklySales = await prisma.dailySale.groupBy({
    by: ['medicineId'],
    where: { ...where, saleDate: { gte: startOfWeek } },
    _sum: { quantity: true },
    orderBy: { _sum: { quantity: 'desc' } },
    take: 10,
  });

  // Monthly sales (this month)
  const monthlySales = await prisma.dailySale.groupBy({
    by: ['medicineId'],
    where: { ...where, saleDate: { gte: startOfMonth } },
    _sum: { quantity: true },
    orderBy: { _sum: { quantity: 'desc' } },
    take: 10,
  });

  // Enrich with medicine names
  const allIds = [...new Set([
    ...dailySales.map(s => s.medicineId),
    ...weeklySales.map(s => s.medicineId),
    ...monthlySales.map(s => s.medicineId),
  ])];
  const medicines = await prisma.medicine.findMany({
    where: { id: { in: allIds } },
    select: { id: true, name: true },
  });
  const medMap = Object.fromEntries(medicines.map(med => [med.id, med.name]));

  const format = (rows) => rows.map(r => ({
    medicine: medMap[r.medicineId] || r.medicineId,
    qty: r._sum.quantity,
  }));

  return {
    daily:   format(dailySales),
    weekly:  format(weeklySales),
    monthly: format(monthlySales),
    asOf: now.toISOString(),
  };
};

// ── Registration data — only queried on demand ────────────────
const gatherRegistrationData = async (pharmacyId) => {
  const now = new Date();
  const startOfToday = new Date(now); startOfToday.setHours(0, 0, 0, 0);
  const startOfWeek  = new Date(now); startOfWeek.setDate(now.getDate() - 7);
  const startOfMonth = new Date(now); startOfMonth.setDate(1); startOfMonth.setHours(0, 0, 0, 0);

  const where = { ...(pharmacyId && { pharmacyId }) };

  // Use groupBy for compact summaries instead of full batch objects
  const [todayBatches, weekBatches, monthBatches] = await Promise.all([
    prisma.medicineBatch.groupBy({
      by: ['medicineId'],
      where: { ...where, createdAt: { gte: startOfToday } },
      _sum: { quantity: true },
      take: 10,
    }),
    prisma.medicineBatch.groupBy({
      by: ['medicineId'],
      where: { ...where, createdAt: { gte: startOfWeek } },
      _sum: { quantity: true },
      take: 10,
    }),
    prisma.medicineBatch.groupBy({
      by: ['medicineId'],
      where: { ...where, createdAt: { gte: startOfMonth } },
      _sum: { quantity: true },
      take: 10,
    }),
  ]);

  // Enrich with medicine names
  const allIds = [...new Set([
    ...todayBatches.map(b => b.medicineId),
    ...weekBatches.map(b => b.medicineId),
    ...monthBatches.map(b => b.medicineId),
  ])];
  const medicines = await prisma.medicine.findMany({
    where: { id: { in: allIds } },
    select: { id: true, name: true },
  });
  const medMap = Object.fromEntries(medicines.map(m => [m.id, m.name]));

  const fmt = (rows) => rows.map(r => ({ medicine: medMap[r.medicineId] || r.medicineId, qty: r._sum.quantity }));

  return {
    today:     fmt(todayBatches),
    thisWeek:  fmt(weekBatches),
    thisMonth: fmt(monthBatches),
  };
};

// ── Transfer data — only queried on demand ────────────────────
const gatherTransferData = async (pharmacyId) => {
  const now = new Date();
  const startOfMonth = new Date(now); startOfMonth.setDate(1); startOfMonth.setHours(0, 0, 0, 0);

  const where = pharmacyId
    ? { OR: [{ requesterPharmacyId: pharmacyId }, { supplierPharmacyId: pharmacyId }] }
    : {};

  const transfers = await prisma.transferRequest.findMany({
    where: { ...where, createdAt: { gte: startOfMonth } },
    include: {
      requesterPharmacy: { select: { name: true } },
      supplierPharmacy: { select: { name: true } },
      items: { include: { medicine: { select: { name: true } } } },
    },
    orderBy: { createdAt: 'desc' },
    take: 20,
  });

  return transfers.map(t => ({
    from: t.requesterPharmacy?.name,
    to: t.supplierPharmacy?.name || 'Main Distributor',
    status: t.status,
    medicines: t.items.map(i => ({ name: i.medicine?.name, qty: i.requestedQty })),
    date: t.createdAt,
  }));
};

// ── Context — compact version to stay within token limits ─────
const gatherContext = async (user, message) => {
  const pharmacyId = user.role === 'ADMIN' ? null : user.pharmacyId;
  const context = { role: user.role, pharmacyId, generatedAt: new Date().toISOString() };

  const intent = detectIntent(message);

  try {
    // Keep only critical items to reduce token count
    if (user.role === 'ADMIN') {
      const ranking = await getShortageRiskRanking(5); // only top 5
      context.criticalShortages = ranking.map(r => ({
        medicine: r.medicineName,
        pharmacy: r.pharmacyName,
        stock: r.currentStock,
        daysLeft: r.daysUntilStockout,
        risk: r.riskLevel,
      }));
    } else {
      const preds = await getLatestPredictions(pharmacyId);
      context.predictions = preds.slice(0, 8).map(p => ({
        medicine: p.medicine?.name,
        stock: p.currentStock,
        daysLeft: Math.round(p.predictedValue),
        avgDaily: p.avgDailySales,
        risk: p.riskLevel,
      }));
    }

    // Top 5 expiry risks
    const expiry = await analyzeExpiryRisk(pharmacyId, 90);
    context.expiryRisks = expiry.slice(0, 5).map(e => ({
      medicine: e.medicineName,
      pharmacy: e.pharmacyName,
      qty: e.quantity,
      daysToExpiry: e.daysUntilExpiry,
      expectedUnsold: e.expectedUnsold,
      risk: e.riskLevel,
    }));

    // Top 10 stock snapshot
    const batches = await prisma.medicineBatch.groupBy({
      by: ['medicineId', 'pharmacyId'],
      where: { ...(pharmacyId && { pharmacyId }), quantity: { gt: 0 }, expiryDate: { gt: new Date() } },
      _sum: { quantity: true },
      orderBy: { _sum: { quantity: 'desc' } },
      take: 10,
    });
    const medicineIds = [...new Set(batches.map((b) => b.medicineId))];
    const medicines = await prisma.medicine.findMany({
      where: { id: { in: medicineIds } },
      select: { id: true, name: true },
    });
    const medMap = Object.fromEntries(medicines.map((m) => [m.id, m]));
    context.topStock = batches.map((b) => ({
      medicine: medMap[b.medicineId]?.name || 'Unknown',
      stock: b._sum.quantity,
    }));

    // ── On-demand: Sales data ─────────────────────────────
    if (intent.wantsSales) {
      context.salesData = await gatherSalesData(pharmacyId, message);
    }

    // ── On-demand: Registration/batch data ───────────────
    if (intent.wantsRegister) {
      context.registrationData = await gatherRegistrationData(pharmacyId);
    }

    // ── On-demand: Transfer data ──────────────────────────
    if (intent.wantsTransfer) {
      context.transferData = await gatherTransferData(pharmacyId);
    }

  } catch (err) {
    context.error = err.message;
  }
  return context;
};

// ── System prompt ─────────────────────────────────────────────
const buildSystemPrompt = (user, context) => {
  const city    = process.env.PHARMACY_CITY    || 'Bahirdar';
  const region  = process.env.PHARMACY_REGION  || 'Amhara Region';
  const country = process.env.PHARMACY_COUNTRY || 'Ethiopia';

  // Strip internal IDs from context before sending — no UUIDs in AI context
  const safeContext = JSON.parse(JSON.stringify(context));
  delete safeContext.pharmacyId;

  // Role label shown to AI — no UUID leakage
  const roleLabel = user.role === 'ADMIN'
    ? 'Admin (Main Distributor warehouse)'
    : user.role === 'PHARMACY_MANAGER'
      ? `Manager (${user.pharmacy?.name || 'pharmacy'})`
      : `Seller (${user.pharmacy?.name || 'pharmacy'})`;

  return [
    `You are PillGuard AI, a medical inventory and health advisor for ${country}.`,
    `User: ${roleLabel}. Location: ${city}, ${region}, ${country}.`,
    '',
    'EXPERTISE: 1) Inventory analysis 2) Health questions any city 3) Purchase recommendations.',
    'RULES: Answer any health question. Never refuse. Use plain text only, no **, *, #, ---.',
    'Never reveal another pharmacy\'s private data to a manager or seller.',
    'If salesData/registrationData/transferData is provided, use it — never say "no real-time data".',
    'Ethiopia: Rainy(Jun-Sep)=malaria,diarrhea. Dry(Oct-Feb)=respiratory,TB.',
    '',
    'LIVE DATA:',
    JSON.stringify(safeContext),
  ].join('\n');
};

// ── Trim history to avoid token overflow ──────────────────────
const trimHistory = (messages, maxPairs = 3) => {
  // Keep only the last N user+assistant pairs to stay under token limits
  const recent = messages.slice(-maxPairs * 2);
  return recent.map(m => ({
    role: m.role === 'assistant' ? 'assistant' : 'user',
    // Truncate long messages in history to save tokens
    content: m.content.length > 400 ? m.content.slice(0, 400) + '...' : m.content,
  }));
};

// ── AI provider calls ─────────────────────────────────────────
const callGroq = async (systemPrompt, history, userMessage) => {
  const Groq = require('groq-sdk');
  const client = new Groq({ apiKey: process.env.GROQ_API_KEY });
  const model = process.env.GROQ_MODEL || 'qwen/qwen3.8-27b';
  const messages = [
    { role: 'system', content: systemPrompt },
    ...trimHistory(history),
    { role: 'user', content: userMessage },
  ];
  const completion = await client.chat.completions.create({ model, messages, max_tokens: 800, temperature: 0.4 });
  return { text: completion.choices[0].message.content, model };
};

const callOpenAI = async (systemPrompt, history, userMessage) => {
  const OpenAI = require('openai');
  const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  const model = process.env.OPENAI_MODEL || 'gpt-4o-mini';
  const messages = [
    { role: 'system', content: systemPrompt },
    ...trimHistory(history),
    { role: 'user', content: userMessage },
  ];
  const completion = await client.chat.completions.create({ model, messages, max_tokens: 800, temperature: 0.4 });
  return { text: completion.choices[0].message.content, model };
};

const callGemini = async (systemPrompt, history, userMessage) => {
  const { GoogleGenerativeAI } = require('@google/generative-ai');
  const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
  const modelName = process.env.GEMINI_MODEL || 'gemini-1.5-flash';
  const model = genAI.getGenerativeModel({ model: modelName });
  const geminiHistory = trimHistory(history).map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }));
  const chat = model.startChat({ history: geminiHistory, generationConfig: { maxOutputTokens: 800, temperature: 0.4 } });
  const fullMessage = geminiHistory.length === 0 ? systemPrompt + '\n\nUser: ' + userMessage : userMessage;
  const result = await chat.sendMessage(fullMessage);
  return { text: result.response.text(), model: modelName };
};

// ── Main chat function ────────────────────────────────────────
const chat = async ({ user, conversationId, message }) => {
  const context = await gatherContext(user, message);  // pass message for intent detection
  const systemPrompt = buildSystemPrompt(user, context);
  const provider = getProvider();

  let conversation;
  if (conversationId) {
    conversation = await prisma.chatConversation.findUnique({
      where: { id: conversationId },
      include: { messages: { orderBy: { createdAt: 'asc' }, take: 20 } },
    });
    if (!conversation || conversation.userId !== user.id) conversation = null;
  }

  if (!conversation) {
    conversation = await prisma.chatConversation.create({
      data: { userId: user.id, title: message.slice(0, 50) },
      include: { messages: true },
    });
  }

  let response;
  if (provider === 'openai') {
    response = await callOpenAI(systemPrompt, conversation.messages, message);
  } else if (provider === 'groq') {
    response = await callGroq(systemPrompt, conversation.messages, message);
  } else {
    response = await callGemini(systemPrompt, conversation.messages, message);
  }

  await prisma.chatMessage.createMany({
    data: [
      { conversationId: conversation.id, role: 'user', content: message },
      { conversationId: conversation.id, role: 'assistant', content: response.text, contextData: context },
    ],
  });

  if (conversation.messages.length === 0) {
    await prisma.chatConversation.update({
      where: { id: conversation.id },
      data: { title: message.slice(0, 60) },
    });
  }

  return { conversationId: conversation.id, message: response.text, provider, model: response.model };
};

// ── Provider info ─────────────────────────────────────────────
const getProviderInfo = () => {
  const provider = getProvider();
  return {
    provider,
    model: provider === 'groq'
      ? (process.env.GROQ_MODEL || 'qwen/qwen3.8-27b')
      : provider === 'openai'
        ? (process.env.OPENAI_MODEL || 'gpt-4o-mini')
        : (process.env.GEMINI_MODEL || 'gemini-1.5-flash'),
    keyConfigured: true,
  };
};

module.exports = { chat, getProviderInfo };
