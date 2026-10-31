import jwt from "jsonwebtoken";

function verifyToken(request, response, next) {
  const authorization = request.headers.authorization;
  const bearerMatch = authorization?.match(/^Bearer\s+(\S+)$/i);
  const token = bearerMatch?.[1];

  if (!token) {
    return response.status(401).json({ message: "A bearer token is required.", success: false });
  }

  if (!process.env.JWT_SECRET) {
    return response.status(500).json({ message: "JWT_SECRET is not configured.", success: false });
  }

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"] });

    if (typeof payload !== "object" || !payload.userId) {
      return response.status(401).json({ message: "Invalid or expired token.", success: false });
    }

    request.user = payload;
    return next();
  } catch {
    return response.status(401).json({ message: "Invalid or expired token.", success: false });
  }
}

export default verifyToken;
