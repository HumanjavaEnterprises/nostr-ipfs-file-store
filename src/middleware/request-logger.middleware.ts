import { Request, Response, NextFunction } from 'express';
import { enhancedLogger } from '../services/enhanced-logger.service';

export function requestLogger(req: Request, res: Response, next: NextFunction) {
  // Initialize request context and add requestId to the request object
  const requestId = enhancedLogger.initRequestContext(req);
  (req as any).requestId = requestId;

  // Capture the original end function
  const originalEnd = res.end;
  const originalWrite = res.write;
  let responseBody = '';

  // Override write to capture response body (if needed)
  res.write = function(chunk: any) {
    responseBody += chunk;
    return originalWrite.apply(res, arguments as any);
  };

  // Override end to log the request after it's complete
  res.end = function(chunk: any) {
    if (chunk) {
      responseBody += chunk;
    }

    // Log the request
    enhancedLogger.logRequest(req, res, requestId);

    // Clear the request context
    enhancedLogger.clearRequestContext(requestId);

    // Call original end function
    return originalEnd.apply(res, arguments as any);
  };

  // Add response time header
  res.on('finish', () => {
    const duration = Date.now() - req[requestStartTime];
    res.setHeader('X-Response-Time', `${duration}ms`);
  });

  // Store request start time
  const requestStartTime = Symbol('requestStartTime');
  req[requestStartTime] = Date.now();

  next();
}
