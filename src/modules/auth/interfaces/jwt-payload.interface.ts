export interface JwtPayload {
  sub: string;      // user ID
  email: string;
  role: string;     // role name
  iat?: number;
  exp?: number;
}
