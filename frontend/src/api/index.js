import api from './axios';

// ── Auth ──────────────────────────────────────────────────────
export const authAPI = {
  login: (data) => api.post('/auth/login', data),
  logout: (data) => api.post('/auth/logout', data),
  me: () => api.get('/auth/me'),
  changePassword: (data) => api.patch('/auth/change-password', data),
  refresh: (data) => api.post('/auth/refresh', data),
};

// ── Users ─────────────────────────────────────────────────────
export const usersAPI = {
  getAll: () => api.get('/users'),
  getOne: (id) => api.get(`/users/${id}`),
  create: (data) => api.post('/users', data),
  update: (id, data) => api.put(`/users/${id}`, data),
  remove: (id) => api.delete(`/users/${id}`),
};

// ── Pharmacies ────────────────────────────────────────────────
export const pharmaciesAPI = {
  getAll: () => api.get('/pharmacies'),
  getOne: (id) => api.get(`/pharmacies/${id}`),
  create: (data) => api.post('/pharmacies', data),
  update: (id, data) => api.put(`/pharmacies/${id}`, data),
  remove: (id) => api.delete(`/pharmacies/${id}`),
  inventorySummary: (id) => api.get(`/pharmacies/${id}/inventory-summary`),
};

// ── Medicines ─────────────────────────────────────────────────
export const medicinesAPI = {
  getAll: () => api.get('/medicines'),
  getOne: (id) => api.get(`/medicines/${id}`),
  create: (data) => api.post('/medicines', data),
  update: (id, data) => api.put(`/medicines/${id}`, data),
  search: (q) => api.get(`/medicines/search?q=${q}`),
};

// ── Batches ───────────────────────────────────────────────────
export const batchesAPI = {
  getAll: (params) => api.get('/batches', { params }),
  getOne: (id) => api.get(`/batches/${id}`),
  register: (data) => api.post('/batches', data),
  adjust: (id, data) => api.patch(`/batches/${id}/adjust`, data),
};

// ── Inventory ─────────────────────────────────────────────────
export const inventoryAPI = {
  get: (params) => api.get('/inventory', { params }),
  network: (params) => api.get('/inventory/network', { params }),
  expiring: (params) => api.get('/inventory/expiring', { params }),
  transactions: (params) => api.get('/inventory/transactions', { params }),
};

// ── Sales ─────────────────────────────────────────────────────
export const salesAPI = {
  record: (data) => api.post('/sales', data),
  getAll: (params) => api.get('/sales', { params }),
  summary: (params) => api.get('/sales/summary', { params }),
};

// ── Transfers ─────────────────────────────────────────────────
export const transfersAPI = {
  getAll: (params) => api.get('/transfers', { params }),
  getOne: (id) => api.get(`/transfers/${id}`),
  create: (data) => api.post('/transfers', data),
  approve: (id, data) => api.patch(`/transfers/${id}/approve`, data),
  reject: (id, data) => api.patch(`/transfers/${id}/reject`, data),
  complete: (id, data) => api.patch(`/transfers/${id}/complete`, data),
  suggestions: (params) => api.get('/transfers/suggestions', { params }),
  redistributionOpportunities: () => api.get('/transfers/redistribution-opportunities'),
};

// ── Predictions / AI ──────────────────────────────────────────
export const predictionsAPI = {
  get: (params) => api.get('/predictions', { params }),
  generate: (data) => api.post('/predictions/generate', data),
  generateAll: () => api.post('/predictions/generate-all'),
  shortageRanking: (params) => api.get('/predictions/shortage-ranking', { params }),
  expiryRisk: (params) => api.get('/predictions/expiry-risk', { params }),
  purchaseRecommendations: (params) => api.get('/predictions/purchase-recommendations', { params }),
};

// ── Alerts ────────────────────────────────────────────────────
export const alertsAPI = {
  getAll: (params) => api.get('/alerts', { params }),
  unreadCount: () => api.get('/alerts/unread-count'),
  markRead: (id) => api.patch(`/alerts/${id}/read`),
  markAllRead: () => api.patch('/alerts/read-all'),
  dismiss: (id) => api.patch(`/alerts/${id}/dismiss`),
};

// ── Chatbot ───────────────────────────────────────────────────
export const chatbotAPI = {
  send: (data) => api.post('/chatbot/message', data),
  provider: () => api.get('/chatbot/provider'),
  conversations: () => api.get('/chatbot/conversations'),
  conversation: (id) => api.get(`/chatbot/conversations/${id}`),
  deleteConversation: (id) => api.delete(`/chatbot/conversations/${id}`),
};

// ── Reports ───────────────────────────────────────────────────
export const reportsAPI = {
  dashboardSummary: (params) => api.get('/reports/dashboard-summary', { params }),
  salesTrend: (params) => api.get('/reports/sales-trend', { params }),
  topMedicines: (params) => api.get('/reports/top-medicines', { params }),
};

// ── Par Levels ────────────────────────────────────────────────
export const parLevelsAPI = {
  getAll: (params) => api.get('/par-levels', { params }),
  getStatus: (params) => api.get('/par-levels/status', { params }),
  upsert: (data) => api.put('/par-levels', data),
  remove: (id) => api.delete(`/par-levels/${id}`),
};

// ── Forecast Accuracy ─────────────────────────────────────────
export const accuracyAPI = {
  get: (params) => api.get('/predictions/accuracy', { params }),
};
