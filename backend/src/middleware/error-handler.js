export function errorHandler(error, request, response, next) {
  if (response.headersSent) {
    return next(error);
  }

  const status = error.name === 'ZodError'
    ? 400
    : Number.isInteger(error.status) && error.status >= 400 && error.status < 600
      ? error.status
      : 500;

  if (status >= 500) {
    console.error(JSON.stringify({
      level: 'error',
      event: 'request_error',
      requestId: request.id,
      errorName: error.name,
      errorCode: error.code
    }));
  }

  return response.status(status).json({
    error: status >= 500 ? 'Internal server error' : error.name === 'ZodError' ? 'Invalid request' : error.message,
    requestId: request.id
  });
}