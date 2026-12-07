/**
 * Standard API response helpers.
 * Always use these so the frontend gets a consistent shape.
 */

const success = (res, data = null, message = 'Success', statusCode = 200) => {
  return res.status(statusCode).json({
    success: true,
    message,
    data,
  });
};

const created = (res, data = null, message = 'Created successfully') => {
  return res.status(201).json({
    success: true,
    message,
    data,
  });
};

const error = (res, message = 'An error occurred', statusCode = 500, errors = null) => {
  const body = { success: false, message };
  if (errors) body.errors = errors;
  return res.status(statusCode).json(body);
};

const notFound = (res, message = 'Resource not found') => {
  return res.status(404).json({ success: false, message });
};

const unauthorized = (res, message = 'Unauthorized') => {
  return res.status(401).json({ success: false, message });
};

const forbidden = (res, message = 'Access denied') => {
  return res.status(403).json({ success: false, message });
};

const badRequest = (res, message = 'Bad request', errors = null) => {
  const body = { success: false, message };
  if (errors) body.errors = errors;
  return res.status(400).json(body);
};

module.exports = { success, created, error, notFound, unauthorized, forbidden, badRequest };
