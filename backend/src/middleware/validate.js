const { validationResult } = require('express-validator');
const { badRequest } = require('../utils/apiResponse');

/**
 * Runs after express-validator chains.
 * Returns 400 with field errors if validation fails.
 */
const validate = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return badRequest(res, 'Validation failed', errors.array());
  }
  next();
};

module.exports = validate;
