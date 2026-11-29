import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { NextApiRequest, NextApiResponse } from 'next';
import { AUTH_COOKIE } from '@/lib/auth-cookie';
import { isForeignOrigin } from '@/lib/request-origin';

interface UserMetadata {
    name?: string;
    avatar_url?: string;
    email?: string;
    email_verified?: boolean;
    phone_verified?: boolean;
    picture?: string;
    provider_id?: string;
    full_name?: string;
    [key: string]: any;
}

export interface UserData {
    id: string;
    email: string;
    name?: string;
    avatar_url?: string;
    role?: string;
    [key: string]: any; // For any additional JWT claims
}

export interface AuthenticatedRequest extends NextApiRequest {
    user: UserData;
    /** The verified Supabase access token, for calls made on the user's behalf. */
    accessToken: string;
}

export class AuthError extends Error {
    statusCode: number;
    /** A cause for code to read, sent beside the message when there is one. */
    reason?: string;

    constructor(message: string, statusCode: number = 401, reason?: string) {
        super(message);
        this.name = 'AuthError';
        this.statusCode = statusCode;
        this.reason = reason;
    }
}

/**
 * Whether Supabase Auth's error is its own trouble instead of an answer about the session.
 * A refusal is a 4xx: an expired, revoked or forged token, a session or a user that is gone.
 * Too many requests (429), a timeout (408), a 5xx, a fetch that failed (status 0) and an answer
 * that can't be read (no status) say nothing about the session. Neither does the gateway
 * refusing this site's own key, though that answer is a 401: no sign-in by the visitor changes
 * it. The API Worker reads its answers the same way (envonvo.api.workers,
 * src/billing/billing_account.ts).
 */
export const signInServiceFailed = (error: unknown): boolean => {
    const { status, message } = (error ?? {}) as { status?: unknown; message?: unknown };
    if (typeof message === 'string' && /invalid api key/i.test(message)) return true;
    const refused =
        typeof status === 'number' && status >= 400 && status < 500 && status !== 408 && status !== 429;
    return !refused;
};

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

// Server-side client used only to validate incoming access tokens against
// Supabase Auth. It holds no session of its own; the token is passed per call.
const authClient: SupabaseClient | null =
    supabaseUrl && supabaseAnonKey
        ? createClient(supabaseUrl, supabaseAnonKey, {
              auth: { persistSession: false, autoRefreshToken: false },
          })
        : null;

/**
 * Verify a Supabase access token and return the user data.
 *
 * The token's signature, expiry and revocation status are validated by
 * Supabase Auth (`GET /auth/v1/user`), so a forged or expired token is
 * rejected instead of being trusted from its decoded claims.
 *
 * @param authorization - Authorization header value (with or without `Bearer `)
 * @returns User data resolved from the verified token
 * @throws AuthError 401 if the token is missing, invalid, expired or revoked; 503 with
 *   `reason: "auth_unavailable"` if Supabase Auth itself failed. Pages send a 401 to /login,
 *   which a signed-in visitor can't get past while the sign-in service is down.
 */
export const verifyAuth = async (
    authorization: string | undefined
): Promise<UserData> => {
    if (!authorization) {
        throw new AuthError('No authorization header');
    }

    if (!authClient) {
        throw new AuthError('Auth is not configured', 500);
    }

    // Remove 'Bearer ' prefix if present
    let token = authorization;
    if (token.startsWith('Bearer ')) {
        token = token.slice(7);
    }

    // The client throws what it can't classify.
    const answer = await authClient.auth
        .getUser(token)
        .catch((error: unknown) => ({ data: { user: null }, error: error ?? new Error('sign-in check failed') }));
    const user = answer.data?.user;
    const failure: unknown = answer.error;
    if (!user && failure && signInServiceFailed(failure)) {
        // Which failure it was, for the logs: its kind and status, never the token or an account.
        const { name, status } = failure as { name?: unknown; status?: unknown };
        console.warn('auth: the sign-in service failed; the request was not treated as signed out', { name, status });
        throw new AuthError('Sign-in is temporarily unavailable. Please try again.', 503, 'auth_unavailable');
    }
    if (failure || !user) {
        throw new AuthError('Invalid token');
    }

    if (!user.id || !user.email) {
        throw new AuthError('Invalid token: missing required claims');
    }

    const metadata = (user.user_metadata ?? {}) as UserMetadata;

    return {
        id: user.id,
        email: user.email,
        name: metadata.name ?? metadata.full_name,
        avatar_url: metadata.avatar_url ?? metadata.picture,
        role: user.role,
    };
};

type ApiHandler = (
    req: AuthenticatedRequest,
    res: NextApiResponse
) => Promise<void> | void;

/**
 * Middleware to verify authentication
 * @param handler - API route handler
 * @returns Wrapped handler with auth verification
 */
export const withAuth = (handler: ApiHandler) => {
    return async (req: NextApiRequest, res: NextApiResponse) => {
        try {
            let authToken = req.headers.authorization;

            if (!authToken || authToken.length === 0) {
                // The cookie rides along on requests other pages send, so only enconvo.com's own
                // pages may sign in with it.
                if (isForeignOrigin(req)) {
                    throw new AuthError('Cross-site request refused', 403);
                }
                try {
                    const authTokenCookie = req.cookies[AUTH_COOKIE];
                    const token = JSON.parse(authTokenCookie)[0];
                    authToken = token;
                } catch (error) {
                    console.log("authToken error", error);
                }
            }

            if (!authToken) {
                throw new AuthError('No authorization header');
            }

            if (authToken.startsWith('Bearer ')) {
                authToken = authToken.slice(7);
            }

            const userData = await verifyAuth(authToken);
            (req as AuthenticatedRequest).user = userData;
            (req as AuthenticatedRequest).accessToken = authToken;
            return await handler(req as AuthenticatedRequest, res);
        } catch (error) {
            if (error instanceof AuthError) {
                if (error.statusCode === 503) res.setHeader('Retry-After', '5');
                return res.status(error.statusCode).json({
                    error: error.message,
                    ...(error.reason ? { reason: error.reason } : {}),
                });
            }
            return res.status(500).json({
                error: 'Internal server error'
            });
        }
    };
};
