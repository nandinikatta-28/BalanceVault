function passThrough(request, response, next) {
  next();
}

export const testRateLimiters = {
  api: passThrough,
  auth: passThrough
};